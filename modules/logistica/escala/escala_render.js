// ==================== modules/logistica/escala/escala_render.js ====================

window.navegarSemanaEscala = function(deltaDias) {
    const inputData = document.getElementById('dataInicioEscala');
    if (!inputData) return;

    const agora = new Date();
    let baseDate;

    if (deltaDias === 0 || !inputData.value) {
        baseDate = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    } else {
        baseDate = new Date(inputData.value + 'T00:00:00');
        baseDate.setDate(baseDate.getDate() + deltaDias);
    }

    const yyyy = baseDate.getFullYear();
    const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
    const dd = String(baseDate.getDate()).padStart(2, '0');
    inputData.value = `${yyyy}-${mm}-${dd}`;
    window.renderizarEscala(true);
};

window.aplicarFiltroStatusEscala = function(status) {
    window.filtroStatusEscalaAtual = status || 'todos';
    const sel = document.getElementById('filtroStatusEscala');
    if (sel && sel.value !== window.filtroStatusEscalaAtual) sel.value = window.filtroStatusEscalaAtual;

    document.querySelectorAll('.escala-kpi-card').forEach(c => c.classList.remove('kpi-ativo'));
    if (window.filtroStatusEscalaAtual === 'todos') document.getElementById('kpiCardEscalados')?.classList.add('kpi-ativo');
    if (window.filtroStatusEscalaAtual === 'ausencias') document.getElementById('kpiCardAusencias')?.classList.add('kpi-ativo');
    if (window.filtroStatusEscalaAtual === 'manuais') document.getElementById('kpiCardExtras')?.classList.add('kpi-ativo');

    window.renderizarEscala(true);
};

window.aplicarFiltroOperacaoEscala = function(valor) {
    window.filtroOperacaoEscalaAtual = valor || 'todos';
    const sel = document.getElementById('filtroOperacaoEscala');
    if (sel && sel.value !== window.filtroOperacaoEscalaAtual) sel.value = window.filtroOperacaoEscalaAtual;
    window.renderizarEscala(true);
};

window.popularSelectMotoristas = function() {
    const select = document.getElementById('buscaMotoristaEscala');
    if (!select) return;

    const valorAtual = select.value;
    let html = '<option value="">Selecione o motorista...</option>';
    const motoristasOrdenados = [...motoristas].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    motoristasOrdenados.forEach(m => { html += `<option value="${m.nome}">${m.nome}</option>`; });

    if (select.innerHTML !== html) {
        select.innerHTML = html;
    }
    if (valorAtual && motoristas.some(m => m.nome === valorAtual)) {
        select.value = valorAtual;
    }
};

// ==================== RENDERIZAÇÃO PRINCIPAL OTIMIZADA ====================
window.renderizarEscala = async function(skipFetch = false) {
    const scrollPos = window.scrollY;
    const container = document.getElementById('escalaContainer');
    const filtroSelectEl = document.getElementById('filtroConjuntoEscala');
    const isFilial1 = (window.currentUser && String(window.currentUser.filial_id) === '1');
    const isFilial6 = window.isFilial6Escala();
    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');

    const btnAtestado = document.getElementById('btnLancarAtestadoLogistica');
    if (btnAtestado) {
        btnAtestado.style.display = isFilial1 ? 'flex' : 'none';
    }

    let filtroOpEl = document.getElementById('filtroOperacaoEscala');
    const filtroStatusEl = document.getElementById('filtroStatusEscala');
    if (isFilial6 && filtroStatusEl && !filtroOpEl) {
        filtroOpEl = document.createElement('select');
        filtroOpEl.id = 'filtroOperacaoEscala';
        filtroOpEl.className = 'dark-select';
        filtroOpEl.title = 'Filtrar por Operação (BA/MG) ou Escala (4x2/4x4)';
        filtroOpEl.style.cssText = 'padding: 2px 8px; font-size: 0.82rem; border-radius: 6px; height: 30px;';
        filtroOpEl.innerHTML = `
            <option value="todos">Op/Escala: Todas</option>
            <option value="BA">Operação: BA</option>
            <option value="MG">Operação: MG</option>
            <option value="4x4">Escala: 4x4 Embarcado</option>
            <option value="4x2">Escala: 4x2 Padrão</option>
        `;
        filtroOpEl.value = window.filtroOperacaoEscalaAtual || 'todos';
        filtroOpEl.addEventListener('change', (e) => window.aplicarFiltroOperacaoEscala(e.target.value));
        filtroStatusEl.insertAdjacentElement('afterend', filtroOpEl);
    } else if (!isFilial6 && filtroOpEl) {
        filtroOpEl.remove();
        window.filtroOperacaoEscalaAtual = 'todos';
    }

    if (!skipFetch) {
        await window.carregarAusenciasGlobais();
    }
    window.popularSelectMotoristas();

    const temSemFrota = motoristas.some(m => window.isMotoristaSemFrota(m));

    if (filtroSelectEl) {
        const valAtual = filtroSelectEl.value;
        let optHtml = '<option value="todos">Todos</option>';
        conjuntos.forEach(c => optHtml += `<option value="${c.id}">Conjunto ${String(c.id).padStart(2, '0')}</option>`);
        if (temSemFrota) optHtml += '<option value="S/F">Sem Frota / Reservas</option>';
        if (filtroSelectEl.innerHTML !== optHtml) {
            filtroSelectEl.innerHTML = optHtml;
            if (valAtual === 'S/F' && temSemFrota) filtroSelectEl.value = 'S/F';
            else if (conjuntos.some(c => String(c.id) === String(valAtual))) filtroSelectEl.value = valAtual;
            else filtroSelectEl.value = 'todos';
        }
    }

    if (!container) return;

    if (motoristas.length === 0) {
        container.innerHTML = '<p style="padding: 20px; text-align: center;">Nenhum motorista registrado.</p>';
        return;
    }

    const inputData = document.getElementById('dataInicioEscala');
    const agora = new Date();
    const dataLocalAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;

    if (inputData && !inputData.value) inputData.value = dataLocalAtual;

    let dataBaseStr = inputData && inputData.value ? inputData.value : dataLocalAtual;
    let dataBase = new Date(dataBaseStr + 'T00:00:00');

    let diasRender = [];
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    for (let i = 0; i < 7; i++) {
        let d = new Date(dataBase);
        d.setDate(d.getDate() + i);
        let ano = d.getFullYear();
        let mes = String(d.getMonth() + 1).padStart(2, '0');
        let dia = String(d.getDate()).padStart(2, '0');

        diasRender.push({
            dateKey: `${ano}-${mes}-${dia}`,
            diaNum: dia + '/' + mes,
            diaTexto: diasSemana[d.getDay()]
        });
    }
    window.currentDatas = diasRender;

    let kpiEscaladosDiaBase = 0;
    let kpiAusenciasSemana = 0;
    let kpiExtrasManuaisSemana = 0;
    const alocacaoTurnoPlaca = {};

    motoristas.forEach(m => {
        const eq = window.getEq(m);
        const grupoTurno = ['D', 'E', 'F'].includes(eq) ? 'NOITE' : 'DIA';

        diasRender.forEach((d, idx) => {
            const aus = window.getAusenciaNoDia(m.id, d.dateKey);
            const esc = window.getEscalaDiaComputada(m, d.dateKey);

            if (aus) { kpiAusenciasSemana++; return; }
            if (esc.status === 'manual') kpiExtrasManuaisSemana++;
            if (esc.caminhao && esc.caminhao !== 'F') {
                if (idx === 0) kpiEscaladosDiaBase++;
                if (esc.caminhao !== 'T' && esc.caminhao !== 'TRAB') {
                    const chave = `${d.dateKey}|${grupoTurno}|${String(esc.caminhao).trim().toUpperCase()}`;
                    if (!alocacaoTurnoPlaca[chave]) alocacaoTurnoPlaca[chave] = [];
                    alocacaoTurnoPlaca[chave].push(m.id);
                }
            }
        });
    });

    window.frotasDescobertasSemana = [];
    const conjuntosOrdenadosBase = [...conjuntos].sort((a, b) => Number(a.id) - Number(b.id));

    conjuntosOrdenadosBase.forEach(conj => {
        if (!conj.caminhoes || conj.caminhoes.length === 0) return;
        const motsConj = motoristas.filter(m => !window.isMotoristaSemFrota(m) && String(m.conjuntoId) === String(conj.id));
        const gDia = motsConj.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)));
        const gNoite = motsConj.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)));

        diasRender.forEach(d => {
            ['DIA', 'NOITE'].forEach(turnoLbl => {
                const grupoRef = turnoLbl === 'DIA' ? gDia : gNoite;
                if (grupoRef.length === 0) return;

                const motRef = grupoRef.find(x => x.turno && x.turno !== '-') || grupoRef[0];
                const turnoDbVal = motRef && motRef.turno && motRef.turno !== '-' ? motRef.turno : (window.getCiclos()[0]?.dbValue || '06:00-18:00');
                let horarioNecessario = turnoDbVal;
                const cMatch = window.getCiclos().find(c => c.dbValue === turnoDbVal);
                if (cMatch) horarioNecessario = turnoLbl === 'DIA' ? cMatch.labelDia : cMatch.labelNoite;

                conj.caminhoes.forEach(cam => {
                    const placa = typeof cam === 'string' ? cam : cam.placa;
                    const frotaNome = isFilial6
                        ? window.formatarVeiculoEscala(placa, conj)
                        : (typeof cam === 'string' ? '-' : (cam.frota || cam.go || '-'));
                    if (!placa) return;

                    const pNorm = String(placa).trim().toUpperCase();
                    const chave = `${d.dateKey}|${turnoLbl}|${pNorm}`;
                    const alocados = alocacaoTurnoPlaca[chave] || [];
                    if (alocados.length === 0) {
                        window.frotasDescobertasSemana.push({
                            dateKey: d.dateKey, diaNum: d.diaNum, diaTexto: d.diaTexto,
                            conjuntoId: conj.id, placa: placa, frota: frotaNome,
                            turno: turnoLbl, horarioLabel: horarioNecessario, turnoDbValue: turnoDbVal
                        });
                    }
                });
            });
        });
    });

    const filtroSelec = filtroSelectEl ? filtroSelectEl.value : 'todos';
    let conjuntosRender = [];

    if (filtroSelec === 'S/F') {
        if (temSemFrota) conjuntosRender.push({ id: 'S/F', isSemFrota: true, caminhoes: [] });
    } else if (filtroSelec !== 'todos') {
        conjuntosRender = conjuntos.filter(c => String(c.id) === String(filtroSelec));
    } else {
        conjuntosRender = [...conjuntos];
        if (temSemFrota) conjuntosRender.push({ id: 'S/F', isSemFrota: true, caminhoes: [] });
    }

    conjuntosRender.sort((a, b) => {
        if (a.isSemFrota) return 1;
        if (b.isSemFrota) return -1;
        return Number(a.id) - Number(b.id);
    });

    const parts = [`<div style="display: flex; justify-content: flex-end; align-items: center; gap: 12px; margin-bottom: 16px;">
        <button onclick="window.gerarTodosFormulariosTrocaTurnoPDF()" title="Imprimir Termo de Opção de Turno para todos os motoristas" style="background: #3b82f6; border: none; color: #fff; border-radius: 6px; padding: 8px 18px; cursor: pointer; font-size: 0.85rem; font-weight: bold; box-shadow: 0 4px 6px rgba(0,0,0,0.3); transition: all 0.2s;">
            <i class="fas fa-print"></i> Gerar Todos os Termos de Turno
        </button>
    </div>`];

    let conjuntosExibidos = 0;

    conjuntosRender.forEach(conj => {
        let motoristasDoConjunto = conj.isSemFrota
            ? motoristas.filter(m => window.isMotoristaSemFrota(m))
            : motoristas.filter(m => !window.isMotoristaSemFrota(m) && String(m.conjuntoId) === String(conj.id));

        if (isFilial6 && window.filtroOperacaoEscalaAtual !== 'todos') {
            motoristasDoConjunto = motoristasDoConjunto.filter(m => {
                if (window.filtroOperacaoEscalaAtual === 'BA' || window.filtroOperacaoEscalaAtual === 'MG') return m.operacao_uf === window.filtroOperacaoEscalaAtual;
                if (window.filtroOperacaoEscalaAtual === '4x4') return m.escala_trabalho === '4x4';
                if (window.filtroOperacaoEscalaAtual === '4x2') return !m.escala_trabalho || m.escala_trabalho === '4x2';
                return true;
            });
        }

        if (motoristasDoConjunto.length === 0) return;

        let temAusenciaConj = false;
        let temManualConj = false;
        const alertasDescobertos = conj.isSemFrota ? [] : window.frotasDescobertasSemana.filter(x => String(x.conjuntoId) === String(conj.id));

        const grupoDia = motoristasDoConjunto.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)))
            .sort((a, b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)) || (a.nome || '').localeCompare(b.nome || ''));
        const grupoNoite = motoristasDoConjunto.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)))
            .sort((a, b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)) || (a.nome || '').localeCompare(b.nome || ''));
        const outros = motoristasDoConjunto.filter(m => !['A', 'B', 'C', 'D', 'E', 'F'].includes(window.getEq(m)))
            .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

        motoristasDoConjunto.forEach(m => {
            diasRender.forEach(d => {
                if (window.getAusenciaNoDia(m.id, d.dateKey)) temAusenciaConj = true;
                if (window.getEscalaDiaComputada(m, d.dateKey).status === 'manual') temManualConj = true;
            });
        });

        if (window.filtroStatusEscalaAtual === 'descobertos' && alertasDescobertos.length === 0) return;
        if (window.filtroStatusEscalaAtual === 'ausencias' && !temAusenciaConj) return;
        if (window.filtroStatusEscalaAtual === 'manuais' && !temManualConj) return;

        conjuntosExibidos++;
        let numeroDisplay = conj.isSemFrota ? `SEM FROTA / RESERVAS (${motoristasDoConjunto.length})` : `CONJUNTO ${String(conj.id).padStart(2, '0')}`;

        let alertasHtml = '';
        if (alertasDescobertos.length > 0) {
            const visiveis = alertasDescobertos.slice(0, 4);
            alertasHtml = visiveis.map(a => {
                const veicAlerta = window.formatarVeiculoEscala(a.placa, conj);
                return `
                <button type="button" class="badge-descoberto" title="Clique para alocar motorista para ${veicAlerta} no dia ${a.diaNum} (${a.turno})" onclick="window.abrirModalFrotasSemMotorista('${a.dateKey}')">
                    <i class="fas fa-exclamation-circle"></i> ${a.diaNum} • ${veicAlerta} (${a.turno === 'DIA' ? '☀️' : '🌙'}) — Alocar
                </button>
            `;
            }).join('');
            if (alertasDescobertos.length > 4) {
                alertasHtml += `<button type="button" class="badge-descoberto" onclick="window.abrirModalFrotasSemMotorista('${alertasDescobertos[0].dateKey}')">+${alertasDescobertos.length - 4} sem motorista</button>`;
            }
        }

        const renderRows = (grupo, tituloGrupo) => {
            if (grupo.length === 0) return '';
            let rowsHtml = `<tr style="background-color: rgba(0,0,0,0.6);">
                <td colspan="${5 + diasRender.length}" style="padding: 8px 15px; font-weight: 800; font-size: 0.8rem; color: #e2e8f0; text-align: left; border: 1px solid rgba(255,255,255,0.05);">
                    ${tituloGrupo}
                </td>
            </tr>`;

            grupo.forEach(m => {
                const isBlocked = m.masterDrive === 'Não' || m.destra === 'Não' || m.status === 'Férias' || m.status === 'Afastado';
                const temPendRH = window.temPendenciaRetornoRH(m.id);
                let eq = window.getEq(m);
                const grupoTurnoMot = ['D', 'E', 'F'].includes(eq) ? 'NOITE' : 'DIA';

                let displayTurno = m.turno || '-';
                if (!isFilial7 && m.turno && m.turno !== '-') {
                    let cicloMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                    if (cicloMatch) {
                        if (['A', 'B', 'C'].includes(eq)) displayTurno = cicloMatch.labelDia;
                        else if (['D', 'E', 'F'].includes(eq)) displayTurno = cicloMatch.labelNoite;
                    }
                }

                let goStr = '-';
                if (conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0];
                    let cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    const getIdentColuna = (cam) => {
                        if (!cam) return '-';
                        if (typeof cam === 'string') return isFilial6 ? window.formatarVeiculoEscala(cam, conj) : '-';
                        if (isFilial6) {
                            const frotaResolvida = window.formatarVeiculoEscala(cam.placa, conj);
                            return (frotaResolvida && frotaResolvida !== cam.placa) ? frotaResolvida : (cam.frota || cam.go || '-');
                        }
                        return cam.frota || cam.go || '-';
                    };
                    let go1 = getIdentColuna(cam1);
                    let go2 = getIdentColuna(cam2);

                    if (eq === 'A' || eq === 'D') goStr = go1;
                    else if (eq === 'B' || eq === 'E') goStr = go2;
                    else if (eq === 'C' || eq === 'F') goStr = (go1 !== '-' && go2 !== '-' && go1 !== go2) ? `${go1} / ${go2}` : (go1 !== '-' ? go1 : go2);
                    else goStr = go1 !== '-' ? go1 : '-';
                }

                let posicaoStr = '-';
                if (eq === 'A' || eq === 'D') posicaoStr = 'FROTA 1';
                else if (eq === 'B' || eq === 'E') posicaoStr = 'FROTA 2';
                else if (eq === 'C' || eq === 'F') posicaoStr = 'FOLGUISTA';

                let flagStatusRH = '';
                if (m.escala_trabalho && m.escala_trabalho !== '4x2') {
                    flagStatusRH += ` <span title="Escala ${m.escala_trabalho}" style="font-size:0.6rem; background:rgba(168,85,247,0.25); color:#d8b4fe; border:1px solid rgba(168,85,247,0.5); padding:1px 5px; border-radius:3px; font-weight:800;">${m.escala_trabalho}</span>`;
                }
                if (isFilial6 && m.operacao_uf) {
                    const bgOp = m.operacao_uf === 'BA' ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)';
                    const corOp = m.operacao_uf === 'BA' ? '#6ee7b7' : '#fcd34d';
                    const bordaOp = m.operacao_uf === 'BA' ? 'rgba(16,185,129,0.5)' : 'rgba(245,158,11,0.5)';
                    flagStatusRH += ` <span title="Operação ${m.operacao_uf}" style="font-size:0.6rem; background:${bgOp}; color:${corOp}; border:1px solid ${bordaOp}; padding:1px 5px; border-radius:3px; font-weight:800;">${m.operacao_uf}</span>`;
                }
                if (m.status === 'Férias') flagStatusRH += ' <span style="font-size:0.6rem; background:#f59e0b; color:#fff; padding:2px 4px; border-radius:3px;">FÉRIAS</span>';
                if (m.status === 'Afastado') flagStatusRH += ' <span style="font-size:0.6rem; background:#ef4444; color:#fff; padding:2px 4px; border-radius:3px;">AFASTADO</span>';
                if (temPendRH) flagStatusRH += ' <span title="Atestado acima de 7 dias aguardando liberação de retorno pelo RH" style="font-size:0.6rem; background:#dc2626; color:#fff; padding:2px 5px; border-radius:3px; font-weight:800;">🔒 PENDENTE RH</span>';

                let horarioFixoDisplay = !isFilial7
                    ? `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); color: #38bdf8; font-weight: bold;">${displayTurno}</td>`
                    : `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); color: #10b981; font-weight: bold;">Revezamento</td>`;

                rowsHtml += `<tr style="background-color: transparent; border-bottom: 1px solid rgba(255,255,255,0.05); transition: background 0.2s;">`;
                rowsHtml += horarioFixoDisplay;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: bold; color: #93c5fd;">${goStr}</td>`;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: 800; color: #f8fafc;">${eq !== '-' ? eq : ''}</td>`;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: 600; color: #cbd5e1;">${posicaoStr}</td>`;
                rowsHtml += `<td class="td-name" style="padding: 8px 15px; border: 1px solid rgba(255,255,255,0.05); text-align: left; ${isBlocked || temPendRH ? 'color: #f87171;' : 'color: #fff;'} font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="overflow: hidden; text-overflow: ellipsis;">${m.nome}${flagStatusRH}</span>
                        <button onclick="window.gerarFormularioTrocaTurnoPDF('${m.id}')" title="Gerar Termo de Opção de Turno" style="background: rgba(59, 130, 246, 0.2); border: 1px solid #3b82f6; color: #93c5fd; border-radius: 4px; padding: 2px 6px; cursor: pointer; font-size: 0.65rem; margin-left: 8px; flex-shrink: 0;"><i class="fas fa-file-pdf"></i> Termo</button>
                    </div>
                </td>`;

                diasRender.forEach(d => {
                    const ausencia = window.getAusenciaNoDia(m.id, d.dateKey);
                    let bgCell, colorCell, borderSide, opcoes, selectDisabled;
                    let esc = window.getEscalaDiaComputada(m, d.dateKey);
                    const isManual = esc.status === 'manual';
                    const isExtraBH = window.__escalaCache.bhSet.has(`${String(m.id)}_${d.dateKey}`);

                    let isConflito = false;
                    let paradaInfo = null;

                    if (ausencia) {
                        if (ausencia === 'PENDENTE RH') {
                            bgCell = 'rgba(220, 38, 38, 0.24)'; colorCell = '#fca5a5'; borderSide = '1px solid rgba(239, 68, 68, 0.65)';
                        } else if (ausencia === 'FÉRIAS') {
                            bgCell = 'rgba(245, 158, 11, 0.22)'; colorCell = '#fcd34d'; borderSide = '1px solid rgba(245, 158, 11, 0.55)';
                        } else {
                            bgCell = ausencia === 'FALTA' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)';
                            colorCell = ausencia === 'FALTA' ? '#ef4444' : '#f59e0b';
                            borderSide = `1px solid rgba(${ausencia === 'FALTA' ? '239, 68, 68' : '245, 158, 11'}, 0.3)`;
                        }
                        selectDisabled = true;
                        opcoes = `<option value="${ausencia}" selected style="background: #1e293b; color: ${colorCell};">${ausencia}</option>`;
                    } else {
                        const isFolga = esc.caminhao === 'F';
                        bgCell = isFolga ? 'rgba(249, 115, 22, 0.15)' : 'rgba(59, 130, 246, 0.15)';
                        colorCell = isFolga ? '#fb923c' : '#93c5fd';
                        borderSide = isFolga ? '1px solid rgba(249, 115, 22, 0.3)' : '1px solid rgba(59, 130, 246, 0.3)';

                        if (isManual) {
                            bgCell = 'rgba(168, 85, 247, 0.18)';
                            borderSide = '1px solid rgba(168, 85, 247, 0.5)';
                        }

                        if (!isFolga && esc.caminhao !== 'T' && esc.caminhao !== 'TRAB') {
                            const chConflito = `${d.dateKey}|${grupoTurnoMot}|${String(esc.caminhao).trim().toUpperCase()}`;
                            if (alocacaoTurnoPlaca[chConflito] && alocacaoTurnoPlaca[chConflito].length > 1) isConflito = true;
                            paradaInfo = window.getParadaNoDia(esc.caminhao, d.dateKey);
                        }

                        opcoes = `<option value="F" ${isFolga ? 'selected' : ''} style="background: #1e293b; color: #fff;">F</option>`;
                        opcoes += `<option value="T" ${esc.caminhao === 'T' || esc.caminhao === 'TRAB' ? 'selected' : ''} style="background: #1e293b; color: #fff;">T</option>`;

                        let veiculoAtualNaLista = false;
                        if (!conj.isSemFrota && conj.caminhoes) {
                            conj.caminhoes.forEach(cam => {
                                const placa = typeof cam === 'string' ? cam : cam.placa;
                                const labelVeiculo = window.formatarVeiculoEscala(placa, conj);
                                if (esc.caminhao === placa) veiculoAtualNaLista = true;
                                opcoes += `<option value="${placa}" ${esc.caminhao === placa ? 'selected' : ''} style="background: #1e293b; color: #fff;">${labelVeiculo}</option>`;
                            });
                        }
                        if (!isFolga && esc.caminhao && esc.caminhao !== 'T' && esc.caminhao !== 'TRAB' && !veiculoAtualNaLista) {
                            const labelExtra = window.formatarVeiculoEscala(esc.caminhao, conj);
                            opcoes += `<option value="${esc.caminhao}" selected style="background: #1e293b; color: #fff;">${labelExtra}</option>`;
                        }
                        if (isManual) opcoes += `<option value="AUTO" style="background: #0f172a; color: #fbbf24; font-weight: bold;">↩ Voltar para Auto</option>`;
                        selectDisabled = isBlocked;
                    }

                    let labelHorario = (isFilial7 && esc.turnoDinamico && esc.turnoDinamico !== '-')
                        ? `<div style="font-size:0.65rem; color:#6ee7b7; font-weight:bold; margin-bottom:2px;">${esc.turnoDinamico}</div>` : '';

                    let badgesCelula = '';
                    let tooltipCelula = isFilial1
                        ? 'Botão direito para ações rápidas (Falta, Atestado, Extra)'
                        : 'Botão direito para ações rápidas (Falta, Extra)';
                    if (ausencia === 'PENDENTE RH') tooltipCelula = 'BLOQUEADO: Atestado superior a 7 dias. Aguardando liberação de retorno no menu RH > Absenteísmo.';
                    else if (ausencia === 'FÉRIAS') tooltipCelula = 'BLOQUEADO: Férias programadas/aprovadas no módulo RH > Controle de Férias.';

                    if (isConflito) {
                        const veicConf = window.formatarVeiculoEscala(esc.caminhao, conj);
                        badgesCelula += `<span class="badge-conflito-celula" title="CONFLITO: ${isFilial6 ? 'Frota' : 'Placa'} duplicada no mesmo turno!"><i class="fas fa-exclamation"></i></span>`;
                        tooltipCelula = `CONFLITO: ${isFilial6 ? 'A frota' : 'A placa'} ${veicConf} está alocada para mais de um motorista neste turno!`;
                    }
                    if (paradaInfo) {
                        const horaPar = window.formatarDataHoraCerta(paradaInfo.data_programada);
                        badgesCelula += `<span class="badge-manutencao-celula"><i class="fas fa-wrench"></i></span>`;
                        tooltipCelula = `PARADA PROGRAMADA (${horaPar}): ${paradaInfo.motivo || 'Manutenção'}`;
                    }
                    if (isExtraBH) badgesCelula += `<span class="badge-bh-celula">BH</span>`;

                    const fontSizeCelula = (ausencia === 'PENDENTE RH' || ausencia === 'FÉRIAS') ? '0.72rem' : '0.9rem';

                    rowsHtml += `<td class="celula-escala-td ${isConflito ? 'celula-conflito' : ''}" title="${tooltipCelula}" oncontextmenu="window.abrirMenuContextoEscala(event, '${m.id}', '${d.dateKey}', ${isManual})" style="padding: 4px; border: 1px solid rgba(255,255,255,0.05); border-left: ${borderSide}; border-right: ${borderSide}; background-color: ${bgCell}; text-align: center; vertical-align: middle;">
                        ${badgesCelula}
                        ${labelHorario}
                        <select class="select-escala-excel" onchange="window.handleEscalaChange(event)" data-motorista="${m.id}" data-data="${d.dateKey}" ${selectDisabled ? 'disabled' : ''} style="width: 100%; padding: 4px 0; background: transparent; border: none; color: ${colorCell}; font-weight: 800; font-size: ${fontSizeCelula}; text-align: center; appearance: none; cursor: ${selectDisabled ? 'not-allowed' : 'pointer'}; outline: none; text-align-last: center;">
                            ${isBlocked && !ausencia ? '<option value="F">Bloq</option>' : opcoes}
                        </select>
                    </td>`;
                });
                rowsHtml += `</tr>`;
            });
            return rowsHtml;
        };

        parts.push(`<div style="background: rgba(15, 23, 42, 0.4); border-radius: 8px; margin-bottom: 26px; border: 1px solid rgba(255,255,255,0.1); overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.3);">
            <div class="conjunto-header-bar">
                <div class="conjunto-titulo">${numeroDisplay}</div>
                <div class="conjunto-alertas-wrap">${alertasHtml}</div>
            </div>
            <div style="overflow-x: auto; width: 100%;">
                <table style="width: 100%; border-collapse: collapse; text-align: center; font-size: 0.85rem; min-width: 950px;">
                    <thead>
                        <tr style="background-color: rgba(30, 41, 59, 0.9); color: #94a3b8; text-transform: uppercase; font-size: 0.75rem; letter-spacing: 0.5px;">
                            <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 12%;">Horário</th>
                            <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 10%;">${isFilial6 ? 'FROTA' : 'FROTA/Placa'}</th>
                            <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 6%;">EQUIPE</th>
                            <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 10%;">Posição</th>
                            <th style="padding: 12px 15px; border: 1px solid rgba(255,255,255,0.05); text-align: left; width: 22%;">Colaborador</th>
                            ${diasRender.map(d => `<th style="padding: 10px 5px; border: 1px solid rgba(255,255,255,0.05); width: 5.7%; color: #cbd5e1;">${d.diaTexto}<br><span style="font-size:0.85rem; font-weight:800; color: #fff;">${d.diaNum}</span></th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${renderRows(grupoDia, '☀️ EQUIPES A, B, C (INÍCIO DIA NA REFERÊNCIA)')}
                        ${renderRows(grupoNoite, '🌙 EQUIPES D, E, F (INÍCIO NOITE NA REFERÊNCIA)')}
                        ${renderRows(outros, '📋 OUTROS / SEM TURNO FIXO')}
                    </tbody>
                </table>
            </div>
        </div>`);
    });

    if (conjuntosExibidos === 0) {
        parts.push(`<div style="background: rgba(15, 23, 42, 0.5); border: 1px dashed rgba(255,255,255,0.15); border-radius: 8px; padding: 35px; text-align: center; color: #94a3b8;">
            <i class="fas fa-check-circle" style="font-size: 2rem; color: #10b981; margin-bottom: 10px; display: block;"></i>
            Nenhum conjunto encontrado para o filtro selecionado.
        </div>`);
    }

    container.innerHTML = parts.join('');

    // Atualiza Cards de KPI (sem bater no banco de novo!)
    const totalDescobertosSemana = window.frotasDescobertasSemana.length;
    const totalDescobertosHoje = diasRender[0] ? window.frotasDescobertasSemana.filter(x => x.dateKey === diasRender[0].dateKey).length : 0;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
    setTxt('kpiEscaladosHoje', kpiEscaladosDiaBase);
    if (diasRender[0]) setTxt('kpiDataBaseLabel', `Dia ${diasRender[0].diaNum} (${diasRender[0].diaTexto})`);
    setTxt('kpiFrotasSemMotorista', totalDescobertosSemana);
    setTxt('kpiFrotasSemMotoristaSub', `${totalDescobertosHoje} hoje • Clique para alocar`);
    setTxt('kpiAusenciasSemana', kpiAusenciasSemana);
    setTxt('kpiExtrasSemana', kpiExtrasManuaisSemana);

    const qtdParadas = (window.paradasProgramadasGlobais || []).length;
    setTxt('kpiParadasOficina', qtdParadas);
    const kpiCardPar = document.getElementById('kpiCardParadas');
    if (kpiCardPar) {
        if (qtdParadas > 0) kpiCardPar.classList.add('alerta-parada-suave');
        else kpiCardPar.classList.remove('alerta-parada-suave');
    }

    if (typeof atualizarStats === 'function') atualizarStats();

    if (document.getElementById('buscaMotoristaEscala') && document.getElementById('buscaMotoristaEscala').value.trim() !== '') {
        window.buscarMotoristaEscala();
    }

    if (skipFetch) window.scrollTo(0, scrollPos);
};

// ==================== BUSCA, DESTAQUE E EDIÇÃO MANUAL ====================
window.limparDestaqueMotorista = function() {
    document.querySelectorAll('#escalaContainer tbody tr').forEach(tr => {
        Array.from(tr.children).forEach(td => {
            td.style.removeProperty('background-color');
            const select = td.querySelector('select');
            if (select) select.style.removeProperty('color');
        });
    });
};

window.limparBuscaMotorista = function() {
    const selectBusca = document.getElementById('buscaMotoristaEscala');
    if (selectBusca) selectBusca.value = '';
    window.limparDestaqueMotorista();
};

window.buscarMotoristaEscala = function() {
    const selectBusca = document.getElementById('buscaMotoristaEscala');
    if (!selectBusca) return;

    const termo = selectBusca.value.trim().toLowerCase();
    window.limparDestaqueMotorista();
    if (termo === '') return;

    let encontrou = false;
    document.querySelectorAll('#escalaContainer tbody tr').forEach(tr => {
        const tdNome = tr.querySelector('.td-name');
        if (tdNome && tdNome.textContent.toLowerCase().includes(termo)) {
            Array.from(tr.children).forEach(td => {
                td.style.setProperty('background-color', 'rgba(253, 224, 71, 0.8)', 'important');
                const select = td.querySelector('select');
                if (select) select.style.setProperty('color', '#000', 'important');
            });
            if (!encontrou) {
                tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
                encontrou = true;
            }
        }
    });
};

window.handleEscalaChange = async function(e) {
    const select = e.target;
    const motoristaIdStr = String(select.dataset.motorista);
    const data = select.dataset.data;
    const novoCaminhao = select.value;

    const m = motoristas.find(mot => String(mot.id) === motoristaIdStr);
    if (!m) return;

    const ausenciaDia = window.getAusenciaNoDia(m.id, data);
    if (ausenciaDia === 'PENDENTE RH' || ausenciaDia === 'FÉRIAS') {
        window.notificarEscala('error', 'Motorista Indisponível', `<b>${m.nome}</b> está bloqueado (${ausenciaDia}) nesta data.`);
        window.renderizarEscala(true);
        return;
    }

    const idExcecao = String(`${m.id}_${data}`);

    if (novoCaminhao === 'AUTO') {
        try {
            await db.deleteEscalaDia(idExcecao);
            if (typeof escalas !== 'undefined' && escalas[m.id]) delete escalas[m.id][data];
            await window.sincronizarDiaCCOLParaRHEscala(m, data, 'AUTO', false, 'CCOL_VOLTAR_AUTO');
            window.notificarEscala('success', 'Voltou para Automático', '', true);
            window.renderizarEscala(true);
        } catch (err) { console.error(err); }
        return;
    }

    if (novoCaminhao !== 'F') {
        const diasSeguidos = window.calcularDiasConsecutivos(m.id, data);
        if (diasSeguidos >= 6) {
            window.notificarEscala(
                'warning',
                'Alerta de Fadiga (Limite Excedido)',
                `Operação bloqueada! Ao escalar <b>${m.nome}</b> no dia <b>${data.split('-').reverse().join('/')}</b>, ele completará <b>${diasSeguidos} dias seguidos</b> de trabalho.<br><br>O limite máximo permitido é de 5 dias consecutivos.`
            );
            window.renderizarEscala(true);
            return;
        }
    }

    try {
        await db.upsertEscala({
            id: idExcecao, motorista_id: String(m.id), data: data,
            turno: m.turno, caminhao: novoCaminhao, status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[m.id]) escalas[m.id] = {};
        escalas[m.id][data] = { turno: m.turno, caminhao: novoCaminhao, status: 'manual' };

        await window.sincronizarDiaCCOLParaRHEscala(m, data, novoCaminhao, false, 'CCOL_AJUSTE_MANUAL');

        window.renderizarEscala(true);
        if (typeof atualizarStats === 'function') atualizarStats();
    } catch (error) {
        console.error(error);
        window.renderizarEscala(true);
    }
};

// ==================== MENU DE CONTEXTO (CLIQUE DIREITO NA CÉLULA) ====================
window.abrirMenuContextoEscala = function(e, motoristaId, dateKey, isManual) {
    e.preventDefault();
    const menu = document.getElementById('escalaContextMenu');
    if (!menu) return;

    const m = motoristas.find(x => String(x.id) === String(motoristaId));
    if (!m) return;

    window._ctxEscalaSelecionado = { motoristaId: m.id, motoristaNome: m.nome, dateKey: dateKey, isManual: isManual };

    document.getElementById('ctxNomeMotorista').innerText = m.nome;
    document.getElementById('ctxDataSelecionada').innerText = `Data: ${dateKey.split('-').reverse().join('/')}`;

    const isFilial1 = (window.currentUser && String(window.currentUser.filial_id) === '1');
    const btnCtxAtestado = menu.querySelector('button[onclick*="ATESTADO"]');
    if (btnCtxAtestado) btnCtxAtestado.style.display = isFilial1 ? 'flex' : 'none';

    const btnAuto = document.getElementById('ctxBtnVoltarAuto');
    if (btnAuto) btnAuto.style.display = isManual ? 'flex' : 'none';

    menu.classList.add('show');

    const menuW = 225, menuH = 230;
    menu.style.left = `${(e.clientX + menuW > window.innerWidth) ? (window.innerWidth - menuW - 10) : e.clientX}px`;
    menu.style.top = `${(e.clientY + menuH > window.innerHeight) ? (window.innerHeight - menuH - 10) : e.clientY}px`;
};

window.fecharMenuContextoEscala = function() {
    const menu = document.getElementById('escalaContextMenu');
    if (menu) menu.classList.remove('show');
};

document.addEventListener('click', window.fecharMenuContextoEscala);
document.addEventListener('scroll', window.fecharMenuContextoEscala, true);

window.executarAcaoContextoEscala = async function(acao) {
    const ctx = window._ctxEscalaSelecionado;
    window.fecharMenuContextoEscala();
    if (!ctx) return;

    if (acao === 'FALTA') {
        await window.abrirModalFaltaLogistica();
        setTimeout(() => {
            const selColab = document.getElementById('absColaborador');
            const inpData = document.getElementById('absDataInicio');
            if (selColab) selColab.value = ctx.motoristaId;
            if (inpData) inpData.value = ctx.dateKey;
        }, 120);
    } else if (acao === 'ATESTADO') {
        await window.abrirModalAtestadoLogistica();
        setTimeout(() => {
            const selColab = document.getElementById('absColaborador');
            const inpData = document.getElementById('absDataInicio');
            if (selColab) selColab.value = ctx.motoristaId;
            if (inpData) {
                inpData.value = ctx.dateKey;
                if (typeof window.calcularDataRetornoAbs === 'function') window.calcularDataRetornoAbs();
            }
        }, 120);
    } else if (acao === 'BH') {
        window.abrirBancoHorasPrePreenchido(ctx.dateKey, '', ctx.motoristaId);
    } else if (acao === 'AUTO') {
        const idExcecao = String(`${ctx.motoristaId}_${ctx.dateKey}`);
        try {
            await db.deleteEscalaDia(idExcecao);
            if (typeof escalas !== 'undefined' && escalas[ctx.motoristaId]) delete escalas[ctx.motoristaId][ctx.dateKey];
            const mInfo = motoristas.find(x => String(x.id) === String(ctx.motoristaId));
            if (mInfo) await window.sincronizarDiaCCOLParaRHEscala(mInfo, ctx.dateKey, 'AUTO', false, 'CCOL_VOLTAR_AUTO');
            window.notificarEscala('success', 'Célula restaurada para Automático', '', true);
            window.renderizarEscala(true);
        } catch(err) { console.error(err); }
    } else if (acao === 'TERMO') {
        window.gerarFormularioTrocaTurnoPDF(ctx.motoristaId);
    }
};