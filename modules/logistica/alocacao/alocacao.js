// ==================== MÓDULO: ALOCAÇÃO GERAL E HISTÓRICO ====================

window.dadosHistoricoMemoria = []; 
window.mapaFrotasAlocacao = {};
window.mapaFrotasAlocacaoCarregado = false;

window.carregarMapaFrotasAlocacao = async function() {
    if (window.mapaFrotasAlocacaoCarregado || !window.supabaseClient) return;
    window.mapaFrotasAlocacaoCarregado = true;

    try {
        let query = window.supabaseClient
            .from('frotas_manutencao')
            .select('cavalo, numero_frota, go');

        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }

        const { data, error } = await query;
        if (!error && data) {
            const mapa = {};
            data.forEach(f => {
                const num = f.numero_frota || f.go || '';
                if (f.cavalo && num) {
                    mapa[f.cavalo.trim().toUpperCase()] = num;
                }
            });
            window.mapaFrotasAlocacao = mapa;

            if (document.getElementById('alocacaoList')) {
                window.renderizarAlocacao();
            }
        }
    } catch (e) {
        console.warn('Não foi possível carregar o mapa de frotas para alocação:', e);
    }
};

window.alternarAbaAlocacao = function(aba) {
    document.getElementById('btnAbaAlocacao').classList.remove('active');
    document.getElementById('btnAbaHistorico').classList.remove('active');
    document.getElementById('abaAlocacaoAtual').style.display = 'none';
    document.getElementById('abaHistoricoAlocacao').style.display = 'none';

    if (aba === 'atual') {
        document.getElementById('btnAbaAlocacao').classList.add('active');
        document.getElementById('abaAlocacaoAtual').style.display = 'block';
        window.renderizarAlocacao();
    } else {
        document.getElementById('btnAbaHistorico').classList.add('active');
        document.getElementById('abaHistoricoAlocacao').style.display = 'block';
        window.renderizarHistoricoEscala();
    }
};

window.renderizarIndicadorTrocaTurno = function() {
    const container = document.getElementById('indicadorTrocaTurno');
    if (!container) return;

    let shiftCounts = {};
    let totalCaminhoesAtivos = 0;

    conjuntos.forEach(conj => {
        let numCaminhoes = conj.caminhoes ? conj.caminhoes.length : 0;
        if (numCaminhoes === 0) return;

        let mots = motoristas.filter(m => String(m.conjuntoId) === String(conj.id));
        let turnosConjunto = new Set();
        
        let motDia = mots.find(m => ['A','B','C'].includes(window.getEq(m)));
        if (motDia && motDia.turno && motDia.turno !== '-') {
            let cMatch = window.getCiclos().find(c => c.dbValue === motDia.turno);
            turnosConjunto.add(cMatch ? cMatch.labelDia : motDia.turno);
        }
        
        let motNoite = mots.find(m => ['D','E','F'].includes(window.getEq(m)));
        if (motNoite && motNoite.turno && motNoite.turno !== '-') {
            let cMatch = window.getCiclos().find(c => c.dbValue === motNoite.turno);
            turnosConjunto.add(cMatch ? cMatch.labelNoite : motNoite.turno);
        }

        turnosConjunto.forEach(t => {
            shiftCounts[t] = (shiftCounts[t] || 0) + numCaminhoes;
        });

        if (turnosConjunto.size > 0) {
            totalCaminhoesAtivos += numCaminhoes;
        }
    });

    if (Object.keys(shiftCounts).length === 0) {
        container.innerHTML = '<div style="color:#94a3b8; font-weight:bold; padding: 10px;">Nenhum turno configurado ou conjunto cadastrado.</div>';
        return;
    }

    const sortedTurnos = Object.keys(shiftCounts).sort((a, b) => {
        const numA = parseInt(a.match(/\d+/)?.[0] || 0, 10);
        const numB = parseInt(b.match(/\d+/)?.[0] || 0, 10);
        return numA - numB;
    });

    let turnosDia = [];
    let turnosNoite = [];

    sortedTurnos.forEach(turnoStr => {
        let horaInicioStr = turnoStr.substring(0, 5);
        let hora = parseInt(horaInicioStr.split(':')[0], 10);
        
        let obj = { label: horaInicioStr, count: shiftCounts[turnoStr] };
        
        if (hora >= 0 && hora <= 11) {
            turnosDia.push(obj);
        } else {
            turnosNoite.push(obj);
        }
    });

    const buildCards = (lista) => {
        let html = '<div style="display: flex; gap: 15px; flex-wrap: wrap; width: 100%; margin-bottom: 15px;">';
        lista.forEach(item => {
            html += `
            <div style="background: rgba(30, 41, 59, 0.8); border: 1px solid rgba(59, 130, 246, 0.5); border-radius: 8px; padding: 15px 20px; flex: 1; min-width: 120px; max-width: 180px; text-align: center; box-shadow: 0 4px 10px rgba(0,0,0,0.2);">
                <div style="font-size: 0.8rem; color: #94a3b8; font-weight: 700; text-transform: uppercase; margin-bottom: 5px;">
                    <i class="fas fa-play-circle" style="color: #3b82f6; margin-right: 4px;"></i> Início
                </div>
                <div style="font-size: 1.8rem; color: #fff; font-weight: 900; margin-bottom: 12px; letter-spacing: 1px;">${item.label}</div>
                <div style="background: rgba(59, 130, 246, 0.15); border-radius: 6px; padding: 8px;">
                    <span style="font-size: 1.8rem; color: #60a5fa; font-weight: 900; line-height: 1;">${item.count}</span>
                    <span style="font-size: 0.8rem; color: #93c5fd; font-weight: bold; text-transform: uppercase; margin-left: 3px;">Cavalos</span>
                </div>
            </div>
            `;
        });
        html += '</div>';
        return html;
    };

    let finalHtml = '<div style="display: flex; flex-direction: column; width: 100%;">';
    
    if (turnosDia.length > 0) {
        let totalDia = turnosDia.reduce((sum, item) => sum + item.count, 0);
        finalHtml += `<div style="width: 100%; color: #fbbf24; font-weight: 800; font-size: 0.95rem; margin-bottom: 10px; margin-top: 5px; text-transform: uppercase; letter-spacing: 1px; display: flex; justify-content: space-between; align-items: center;">
            <span><i class="fas fa-sun" style="margin-right: 5px;"></i> Início Turno do Dia</span>
            <span style="font-size: 0.75rem; color: #64748b; font-weight: bold; text-transform: none; letter-spacing: normal;">Frotas: ${totalDia} Cavalos</span>
        </div>`;
        finalHtml += buildCards(turnosDia);
    }
    
    if (turnosNoite.length > 0) {
        let totalNoite = turnosNoite.reduce((sum, item) => sum + item.count, 0);
        finalHtml += `<div style="width: 100%; color: #93c5fd; font-weight: 800; font-size: 0.95rem; margin-bottom: 10px; margin-top: 10px; text-transform: uppercase; letter-spacing: 1px; display: flex; justify-content: space-between; align-items: center;">
            <span><i class="fas fa-moon" style="margin-right: 5px;"></i> Início Turno da Noite</span>
            <span style="font-size: 0.75rem; color: #64748b; font-weight: bold; text-transform: none; letter-spacing: normal;">Frotas: ${totalNoite} Cavalos</span>
        </div>`;
        finalHtml += buildCards(turnosNoite);
    }

    if (totalCaminhoesAtivos > 0) {
        finalHtml += `<div style="width: 100%; text-align: right; margin-top: 5px; border-top: 1px dashed rgba(255,255,255,0.1); padding-top: 10px;">
            <span style="font-size: 0.8rem; color: #94a3b8; font-weight: 700;">Total da Frota Operante no Conjunto: <span style="color: #cbd5e1;">${totalCaminhoesAtivos} Cavalos Únicos</span></span>
        </div>`;
    }

    finalHtml += '</div>';
    container.innerHTML = finalHtml;
};

window.renderizarAlocacao = function() {
    if (!window.mapaFrotasAlocacaoCarregado) {
        window.carregarMapaFrotasAlocacao();
    }

    if(typeof window.renderizarIndicadorTrocaTurno === 'function') window.renderizarIndicadorTrocaTurno();
    
    const tbody = document.getElementById('alocacaoList');
    if (!tbody) return;

    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');
    const totalColunas = isFilial6 ? 7 : 5;

    const trCabecalho = document.getElementById('trCabecalhoAlocacao');
    if (trCabecalho) {
        trCabecalho.innerHTML = isFilial6 ? `
            <th>Motorista</th>
            <th>Equipe</th>
            <th>Escala</th>
            <th>Operação</th>
            <th>Turno Padrão</th>
            <th>Conjunto</th>
            <th>Escala Manual</th>
        ` : `
            <th>Motorista</th>
            <th>Equipe</th>
            <th>Turno Padrão</th>
            <th>Conjunto</th>
            <th>Escala Manual</th>
        `;
    }
    
    if (motoristas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${totalColunas}" style="text-align: center; padding: 20px;">Nenhum motorista registrado</td></tr>`; 
        return;
    }

    const getTurnoConjunto = (conjId) => {
        if (!conjId) return "ZZZ";
        const mots = motoristas.filter(m => String(m.conjuntoId) === String(conjId));
        const motDia = mots.find(m => m.turno && m.turno !== '-' && ['A','B','C'].includes(window.getEq(m)));
        if (motDia) return motDia.turno;
        const motComTurno = mots.find(m => m.turno && m.turno !== '-');
        return motComTurno ? motComTurno.turno : "ZZY"; 
    };

    const formatarCaminhaoComFrota = (cam) => {
        if (!cam) return '';
        let placa = (typeof cam === 'string') ? cam.trim() : (cam.placa || cam.cavalo || '').trim();
        if (!placa) return '';

        let numFrota = '';
        if (typeof cam === 'object') {
            numFrota = cam.numero_frota || cam.frota || cam.numeroFrota || '';
        }
        if (!numFrota && window.mapaFrotasAlocacao) {
            numFrota = window.mapaFrotasAlocacao[placa.toUpperCase()] || '';
        }
        if (!numFrota && typeof window.frotasManutencao !== 'undefined' && Array.isArray(window.frotasManutencao)) {
            const fMatch = window.frotasManutencao.find(f => f.cavalo && f.cavalo.trim().toUpperCase() === placa.toUpperCase());
            if (fMatch) numFrota = fMatch.numero_frota || fMatch.go || '';
        }

        return numFrota ? `${placa} (${numFrota})` : placa;
    };

    const getNomeConjuntoDisplay = (c) => {
        const numConjunto = `Conj. ${String(c.id).padStart(2, '0')}`;
        if (c && c.caminhoes && c.caminhoes.length > 0) {
            let cam1 = c.caminhoes[0];
            let cam2 = c.caminhoes.length > 1 ? c.caminhoes[1] : null;
            let p1Raw = (typeof cam1 === 'string') ? cam1.trim() : (cam1.placa || cam1.cavalo || '').trim();
            let p2Raw = cam2 ? ((typeof cam2 === 'string') ? cam2.trim() : (cam2.placa || cam2.cavalo || '').trim()) : '';

            let p1Fmt = formatarCaminhaoComFrota(cam1);
            let p2Fmt = formatarCaminhaoComFrota(cam2);

            if (p1Raw && p2Raw && p1Raw !== p2Raw) return `${numConjunto} - ${p1Fmt} | ${p2Fmt}`;
            if (p1Fmt) return `${numConjunto} - ${p1Fmt}`;
        }
        return `Conjunto ${String(c.id).padStart(2, '0')}`;
    };

    const motoristasOrdenados = [...motoristas].sort((a, b) => {
        const conjA = a.conjuntoId ? Number(a.conjuntoId) : 999999;
        const conjB = b.conjuntoId ? Number(b.conjuntoId) : 999999;
        
        if (conjA !== conjB) return conjA - conjB;
        
        const turnoA = getTurnoConjunto(a.conjuntoId);
        const turnoB = getTurnoConjunto(b.conjuntoId);
        const horaA = turnoA.match(/\d+/) ? parseInt(turnoA.match(/\d+/)[0], 10) : 9999;
        const horaB = turnoB.match(/\d+/) ? parseInt(turnoB.match(/\d+/)[0], 10) : 9999;
        
        if (horaA !== horaB) return horaA - horaB;
        
        const eqA = window.getEq(a);
        const eqB = window.getEq(b);
        if (window.pesoEquipe(eqA) !== window.pesoEquipe(eqB)) return window.pesoEquipe(eqA) - window.pesoEquipe(eqB);
        
        return a.nome.localeCompare(b.nome);
    });

    let html = '';
    let lastGroup = null; 

    motoristasOrdenados.forEach(m => {
        const isBlocked = m.masterDrive === 'Não' || m.destra === 'Não' || m.status === 'Férias' || m.status === 'Afastado';
        const currentConjunto = m.conjuntoId ? Number(m.conjuntoId) : 'sem_conjunto';
        let eq = window.getEq(m);
        let currentGroup = currentConjunto;

        if (currentGroup !== lastGroup) {
            const dbValOriginal = getTurnoConjunto(m.conjuntoId);
            let badgeTexto = "S/ Horário";
            if (dbValOriginal !== 'ZZZ' && dbValOriginal !== 'ZZY') {
                let cl = window.getCiclos().find(c => c.dbValue === dbValOriginal);
                badgeTexto = cl ? `Iniciando às ${cl.base}` : dbValOriginal;
            }

            let tituloConjunto = `RESERVAS / SEM CONJUNTO`;
            if (m.conjuntoId) {
                const conj = conjuntos.find(c => String(c.id) === String(m.conjuntoId));
                if (conj) tituloConjunto = getNomeConjuntoDisplay(conj);
            }

            const btnReset = m.conjuntoId ? `<button onclick="window.resetarCicloConjunto(${m.conjuntoId})" style="background: rgba(239, 68, 68, 0.1); border: 1px solid #ef4444; color: #ef4444; padding: 4px 12px; border-radius: 4px; font-size: 0.75rem; cursor: pointer; font-weight: bold; transition: 0.2s;">ZERAR CICLO</button>` : '';
            
            let selectTurnoGlobal = '';
            if (m.conjuntoId) {
                let opcoesTurno = window.getCiclos().map(c => `<option value="${c.dbValue}">Iniciando às ${c.base}</option>`).join('');
                selectTurnoGlobal = `
                    <select class="select-turno-global" data-conjunto="${m.conjuntoId}" style="margin-left: 15px; background: rgba(15, 23, 42, 0.9); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.5); border-radius: 6px; padding: 4px 8px; font-weight: bold; cursor: pointer; font-size: 0.8rem; outline: none;">
                        <option value="">🔄 Mudar Horário da Equipe...</option>
                        ${opcoesTurno}
                    </select>
                `;
            }

            let badgeHorario = '';
            if (dbValOriginal !== 'ZZZ' && dbValOriginal !== 'ZZY') {
                badgeHorario = `<span style="background: #3b82f6; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 0.85rem; margin-right: 12px;"><i class="far fa-clock"></i> ${badgeTexto}</span>`;
            }
            if (isFilial7) {
                badgeHorario += `<span style="background: #10b981; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 0.85rem; margin-right: 12px;"><i class="fas fa-sync-alt"></i> Rev. Dinâmico 4x2</span>`;
            }

            html += `
                <tr style="background-color: #0f172a; border-top: 2px solid #3b82f6;">
                    <td colspan="${totalColunas}" style="text-align: left; padding: 12px 15px; font-weight: 800; color: #fff; font-size: 0.95rem; text-transform: uppercase; letter-spacing: 1px;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div style="display: flex; align-items: center;">
                                ${badgeHorario}
                                ${tituloConjunto}
                                ${selectTurnoGlobal}
                            </div>
                            <div>${btnReset}</div>
                        </div>
                    </td>
                </tr>
            `;
            
            lastGroup = currentGroup;
        }
        
        let posicaoTag = '';
        if (eq === 'A' || eq === 'D') posicaoTag = '<span style="display:inline-block; width: 75px; font-size: 0.65rem; background: #2563eb; color: #fff; padding: 3px; border-radius: 4px; text-align: center; font-weight: bold; margin-right: 8px;">FROTA 1</span>';
        else if (eq === 'B' || eq === 'E') posicaoTag = '<span style="display:inline-block; width: 75px; font-size: 0.65rem; background: #7c3aed; color: #fff; padding: 3px; border-radius: 4px; text-align: center; font-weight: bold; margin-right: 8px;">FROTA 2</span>';
        else if (eq === 'C' || eq === 'F') posicaoTag = '<span style="display:inline-block; width: 75px; font-size: 0.65rem; background: #ea580c; color: #fff; padding: 3px; border-radius: 4px; text-align: center; font-weight: bold; margin-right: 8px;">FOLGUISTA</span>';
        else posicaoTag = '<span style="display:inline-block; width: 75px; font-size: 0.65rem; background: #475569; color: #fff; padding: 3px; border-radius: 4px; text-align: center; font-weight: bold; margin-right: 8px;">RESERVA</span>';
        
        let isNoite = false;
        let turnoDisplay = '';

        if (['D', 'E', 'F'].includes(eq)) isNoite = true;
        if (['A', 'B', 'C'].includes(eq)) turnoDisplay = '<span style="color: #fbbf24; font-size: 0.75rem;">☀️ Turno Dia</span>';
        else if (['D', 'E', 'F'].includes(eq)) turnoDisplay = '<span style="color: #93c5fd; font-size: 0.75rem;">🌙 Turno Noite</span>';

        let wMot = isFilial6 ? '18%' : '22%';
        let wEq  = isFilial6 ? '19%' : '26%';
        let wEsc = '12%';
        let wOpe = '9%';
        let wTur = isFilial6 ? '12%' : '14%';
        let wCon = isFilial6 ? '19%' : '25%';
        let wMan = isFilial6 ? '11%' : '13%';

        let equipeSelectOptions = `<option value="-" ${eq === '-' ? 'selected' : ''}>Sem EQ</option>`;
        equipeSelectOptions += `
            <option value="A" ${eq === 'A' ? 'selected' : ''}>A (Dia)</option>
            <option value="B" ${eq === 'B' ? 'selected' : ''}>B (Dia)</option>
            <option value="C" ${eq === 'C' ? 'selected' : ''}>C (Dia)</option>
            <option value="D" ${eq === 'D' ? 'selected' : ''}>D (Noite)</option>
            <option value="E" ${eq === 'E' ? 'selected' : ''}>E (Noite)</option>
            <option value="F" ${eq === 'F' ? 'selected' : ''}>F (Noite)</option>
        `;

        let equipeSelect = `
            <div style="display: flex; align-items: center; justify-content: flex-start;">
                ${posicaoTag}
                <select class="select-aloc-equipe select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: ${isFilial6 ? '115px' : '140px'}; font-weight: bold; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; padding: 6px;">
                    ${equipeSelectOptions}
                </select>
            </div>`;

        let colunasFilial6 = '';
        if (isFilial6) {
            const escalaAtual = m.escala_trabalho || '4x2';
            const operacaoAtual = m.operacao_uf || '';

            const corBordaEscala = escalaAtual === '4x4' ? 'rgba(168, 85, 247, 0.7)' : 'rgba(255,255,255,0.1)';
            const corTextoEscala = escalaAtual === '4x4' ? '#d8b4fe' : '#e2e8f0';

            const corBordaOperacao = operacaoAtual === 'BA' ? 'rgba(16, 185, 129, 0.7)' : (operacaoAtual === 'MG' ? 'rgba(245, 158, 11, 0.7)' : 'rgba(255,255,255,0.1)');
            const corTextoOperacao = operacaoAtual === 'BA' ? '#6ee7b7' : (operacaoAtual === 'MG' ? '#fcd34d' : '#e2e8f0');

            colunasFilial6 = `
                <td style="padding: 10px; vertical-align: middle; width: ${wEsc};">
                    <select class="select-aloc-escala select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; font-weight: bold; color: ${corTextoEscala}; background: rgba(0,0,0,0.3); border: 1px solid ${corBordaEscala}; border-radius: 4px; padding: 6px;">
                        <option value="4x2" ${escalaAtual === '4x2' ? 'selected' : ''}>4x2 (Padrão)</option>
                        <option value="4x4" ${escalaAtual === '4x4' ? 'selected' : ''}>4x4 Embarcado</option>
                    </select>
                </td>
                <td style="padding: 10px; vertical-align: middle; width: ${wOpe};">
                    <select class="select-aloc-operacao select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; font-weight: bold; color: ${corTextoOperacao}; background: rgba(0,0,0,0.3); border: 1px solid ${corBordaOperacao}; border-radius: 4px; padding: 6px;">
                        <option value="" ${!operacaoAtual ? 'selected' : ''}>-</option>
                        <option value="BA" ${operacaoAtual === 'BA' ? 'selected' : ''}>BA</option>
                        <option value="MG" ${operacaoAtual === 'MG' ? 'selected' : ''}>MG</option>
                    </select>
                </td>
            `;
        }
        
        let opcoesIndividual = '<option value="-">-</option>';
        window.getCiclos().forEach(c => {
            let labelVisual = isNoite ? c.labelNoite : c.labelDia;
            if (eq === '-') labelVisual = c.labelDia; 
            if (isFilial7) labelVisual = `${c.labelDia} / ${c.labelNoite}`;
            let selected = (m.turno === c.dbValue) ? 'selected' : '';
            opcoesIndividual += `<option value="${c.dbValue}" ${selected}>${labelVisual}</option>`;
        });

        let turnoSelect = `<select class="select-aloc-turno select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; padding: 6px;">
            ${isBlocked ? '<option value="-">-</option>' : opcoesIndividual}
        </select>`;
        
        // Geração do dropdown com o número do conjunto, placa e número da frota
        let conjuntoSelect = `<select class="select-aloc-conjunto select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; padding: 6px;">
            <option value="">Não Alocado</option>
            ${isBlocked ? '' : conjuntos.map(c => `<option value="${c.id}" ${String(m.conjuntoId) === String(c.id) ? 'selected' : ''}>${getNomeConjuntoDisplay(c)}</option>`).join('')}
        </select>`;
        
        let botaoManual = '';
        if (m.data_ancora) {
            const partesData = m.data_ancora.split('-'); 
            const dataFormatada = partesData.length === 3 ? `${partesData[2]}/${partesData[1]}` : 'Ajustado';
            botaoManual = `<button class="btn-primary-green" style="width: 100%; padding: 7px; font-size: 0.75rem; font-weight: bold; border-radius: 4px;" onclick="window.abrirModalEscalaManual('${m.id}')" ${isBlocked ? 'disabled' : ''}>Ciclo (${dataFormatada})</button>`;
        } else {
            botaoManual = `<button class="btn-primary-blue" style="width: 100%; padding: 7px; font-size: 0.75rem; font-weight: bold; border-radius: 4px;" onclick="window.abrirModalEscalaManual('${m.id}')" ${isBlocked ? 'disabled' : ''}>Ajustar Ciclo</button>`;
        }
        
        let bgRow = 'transparent';
        if (!isBlocked) {
            if (['A', 'B', 'C'].includes(eq)) bgRow = 'rgba(253, 230, 138, 0.05)';
            else if (['D', 'E', 'F'].includes(eq)) bgRow = 'rgba(191, 219, 254, 0.05)';
        }
        
        let flagStatusRH = '';
        if (m.status === 'Férias') flagStatusRH = ' <span style="font-size:0.6rem; background:#f59e0b; color:#fff; padding:2px 4px; border-radius:3px;">FÉRIAS</span>';
        if (m.status === 'Afastado') flagStatusRH = ' <span style="font-size:0.6rem; background:#ef4444; color:#fff; padding:2px 4px; border-radius:3px;">AFASTADO</span>';

        html += `<tr style="${isBlocked ? 'background-color: rgba(239, 68, 68, 0.1);' : `background-color: ${bgRow};`} border-bottom: 1px solid rgba(255,255,255,0.05);">
            <td style="padding: 12px 15px; vertical-align: middle; width: ${wMot};">
                <div style="${isBlocked ? 'color: #ef4444;' : 'color: #f8fafc;'} font-weight: 800; font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${m.nome}${flagStatusRH}</div>
                ${turnoDisplay}
            </td>
            <td style="padding: 10px; vertical-align: middle; width: ${wEq};">${equipeSelect}</td>
            ${colunasFilial6}
            <td style="padding: 10px; vertical-align: middle; width: ${wTur};">${turnoSelect}</td>
            <td style="padding: 10px; vertical-align: middle; width: ${wCon};">${conjuntoSelect}</td>
            <td style="padding: 10px; vertical-align: middle; width: ${wMan};">${botaoManual}</td>
        </tr>`;
    });

    tbody.innerHTML = html;

    document.querySelectorAll('.select-aloc-equipe, .select-aloc-turno, .select-aloc-conjunto, .select-aloc-escala, .select-aloc-operacao').forEach(el => el.addEventListener('change', window.updateAlocacao));
    
    document.querySelectorAll('.select-turno-global').forEach(el => el.addEventListener('change', async (e) => {
        const conjuntoId = e.target.dataset.conjunto;
        const novoTurnoDbValue = e.target.value;
        if (!novoTurnoDbValue) return;

        const cicloInfo = window.getCiclos().find(c => c.dbValue === novoTurnoDbValue);
        if (!confirm(`Confirmar mudança do Conjunto ${conjuntoId} para "${cicloInfo.base}"?`)) {
            e.target.value = ""; 
            return;
        }

        try {
            e.target.disabled = true;
            const hojeStr = new Date().toISOString().split('T')[0];
            const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();
            const motsToUpdate = motoristas.filter(m => String(m.conjuntoId) === String(conjuntoId));
            
            for (let m of motsToUpdate) {
                let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];
                
                const dataAncoraMantida = m.data_ancora || hojeStr;

                if (historico.length === 0) {
                    historico.push({
                        data_inicio: '2020-01-01',
                        timestamp: '2020-01-01T00:00:00.000Z',
                        equipe: m.equipe || '-',
                        turno: m.turno || '-',
                        conjuntoId: m.conjuntoId || null,
                        data_ancora: dataAncoraMantida,
                        escala_trabalho: m.escala_trabalho || '4x2',
                        operacao_uf: m.operacao_uf || null
                    });
                }
                
                historico.push({
                    data_inicio: hojeStr,
                    timestamp: timestampAtual,
                    equipe: m.equipe,
                    turno: novoTurnoDbValue,
                    conjuntoId: m.conjuntoId,
                    data_ancora: dataAncoraMantida,
                    escala_trabalho: m.escala_trabalho || '4x2',
                    operacao_uf: m.operacao_uf || null
                });
                
                m.turno = novoTurnoDbValue;
                m.data_ancora = dataAncoraMantida;
                m.historico_alocacao = historico;

                const { error } = await window.supabaseClient.from('rh_colaboradores').update({
                    turno: novoTurnoDbValue,
                    data_ancora: dataAncoraMantida,
                    historico_alocacao: historico
                }).eq('id', m.id);

                if (error) {
                    console.error("Erro do Supabase na atualização global:", error);
                    alert("Erro ao salvar no banco. Veja o F12.");
                }
            }
            
            alert("Turno atualizado em lote com sucesso!");
            window.renderizarAlocacao();
            if(typeof window.renderizarEscala === 'function') window.renderizarEscala();
        } catch(err) {
            console.error(err);
            alert("Erro ao alterar turno em lote.");
        }
    }));
};

window.updateAlocacao = async function(e) {
    const select = e.target;
    const motoristaId = select.dataset.id;
    const m = motoristas.find(x => String(x.id) === String(motoristaId));
    if (!m) return;

    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const tr = select.closest('tr');
    const novaEquipe = tr.querySelector('.select-aloc-equipe').value;
    const novoTurno = tr.querySelector('.select-aloc-turno').value;
    const novoConjuntoId = tr.querySelector('.select-aloc-conjunto').value || null;
    const selectEscala = tr.querySelector('.select-aloc-escala');
    const selectOperacao = tr.querySelector('.select-aloc-operacao');
    const novaEscala = selectEscala ? selectEscala.value : (m.escala_trabalho || '4x2');
    const novaOperacao = selectOperacao ? (selectOperacao.value || null) : (m.operacao_uf || null);
    
    const hojeStr = new Date().toISOString().split('T')[0];
    const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();
    let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];

    const dataAncoraMantida = m.data_ancora || hojeStr;

    if (historico.length === 0) {
        const regBase = {
            data_inicio: '2020-01-01',
            timestamp: '2020-01-01T00:00:00.000Z',
            equipe: m.equipe || '-',
            turno: m.turno || '-',
            conjuntoId: m.conjuntoId || null,
            data_ancora: dataAncoraMantida
        };
        if (isFilial6) {
            regBase.escala_trabalho = m.escala_trabalho || '4x2';
            regBase.operacao_uf = m.operacao_uf || null;
        }
        historico.push(regBase);
    }

    const novoRegistro = {
        data_inicio: hojeStr,
        timestamp: timestampAtual,
        equipe: novaEquipe,
        turno: novoTurno,
        conjuntoId: novoConjuntoId,
        data_ancora: dataAncoraMantida
    };
    if (isFilial6) {
        novoRegistro.escala_trabalho = novaEscala;
        novoRegistro.operacao_uf = novaOperacao;
    }
    historico.push(novoRegistro);

    m.equipe = novaEquipe;
    m.turno = novoTurno;
    m.conjuntoId = novoConjuntoId;
    m.data_ancora = dataAncoraMantida;
    if (isFilial6) {
        m.escala_trabalho = novaEscala;
        m.operacao_uf = novaOperacao;
    }
    m.historico_alocacao = historico;

    select.disabled = true;

    const payloadUpdate = {
        equipe: novaEquipe,
        turno: novoTurno,
        conjuntoId: novoConjuntoId ? novoConjuntoId : null, 
        data_ancora: dataAncoraMantida,
        historico_alocacao: historico
    };
    if (isFilial6) {
        payloadUpdate.escala_trabalho = novaEscala;
        payloadUpdate.operacao_uf = novaOperacao;
    }

    try {
        const { error } = await window.supabaseClient.from('rh_colaboradores').update(payloadUpdate).eq('id', motoristaId);

        if (error) {
            console.error("ERRO DO SUPABASE:", error);
            alert("Erro ao salvar no banco de dados!\nMotivo: " + error.message);
            select.disabled = false;
            return;
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            const extraLog = isFilial6 ? ` / Esc:${novaEscala} / Op:${novaOperacao || '-'}` : '';
            window.registrarLogAuditoria('Logística', 'Alocação', `Alocação atualizada: ${m.nome} (Eq:${novaEquipe} / Cj:${novoConjuntoId || 'S/F'}${extraLog})`, 'Info');
        }

        select.disabled = false;
        window.renderizarAlocacao();
        if(typeof window.renderizarEscala === 'function') window.renderizarEscala();
    } catch(error) {
        console.error("Erro inesperado no Javascript:", error);
        alert("Erro ao atualizar alocação. Verifique o console.");
        select.disabled = false;
    }
};

window.resetarCicloConjunto = async function(conjuntoId) {
    if(!confirm(`Deseja resetar o ciclo 4x2 do Conjunto ${conjuntoId} para a data de HOJE?`)) return;

    const mots = motoristas.filter(m => String(m.conjuntoId) === String(conjuntoId));
    const hojeStr = new Date().toISOString().split('T')[0];
    const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();

    for (let m of mots) {
        let eq = window.getEq(m);
        let diasParaSubtrair = 0;
        
        if (eq === 'A' || eq === 'D') diasParaSubtrair = 0;
        else if (eq === 'B' || eq === 'E') diasParaSubtrair = 2;
        else if (eq === 'C' || eq === 'F') diasParaSubtrair = 4;

        let dataAncoraObj = new Date(hojeStr + 'T00:00:00');
        dataAncoraObj.setDate(dataAncoraObj.getDate() - diasParaSubtrair);
        
        const ano = dataAncoraObj.getFullYear();
        const mes = String(dataAncoraObj.getMonth() + 1).padStart(2, '0');
        const dia = String(dataAncoraObj.getDate()).padStart(2, '0');
        const novaAncora = `${ano}-${mes}-${dia}`;

        m.data_ancora = novaAncora;
        
        let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];
        if (historico.length === 0) {
            historico.push({ data_inicio: '2020-01-01', timestamp: '2020-01-01T00:00:00.000Z', equipe: m.equipe || '-', turno: m.turno || '-', conjuntoId: m.conjuntoId || null, data_ancora: m.data_ancora || null });
        }
        
        historico.push({
            data_inicio: hojeStr,
            timestamp: timestampAtual,
            equipe: m.equipe,
            turno: m.turno,
            conjuntoId: m.conjuntoId,
            data_ancora: novaAncora
        });
        m.historico_alocacao = historico;

        await window.supabaseClient.from('rh_colaboradores').update({
            data_ancora: novaAncora,
            historico_alocacao: historico
        }).eq('id', m.id);
    }
    
    alert('Ciclos resetados com sucesso!');
    window.renderizarAlocacao();
    if(typeof window.renderizarEscala === 'function') window.renderizarEscala();
};

window.salvarEscalaManual = async function() {
    const motId = document.getElementById('manualMotId').value;
    const dataAncora = document.getElementById('manualDataInicio').value;
    if (!dataAncora) { alert("Informe a data."); return; }

    const m = motoristas.find(x => String(x.id) === String(motId));
    if (!m) return;

    m.data_ancora = dataAncora;
    
    const hojeStr = new Date().toISOString().split('T')[0];
    const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();
    let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];
    
    if (historico.length === 0) {
        historico.push({ data_inicio: '2020-01-01', timestamp: '2020-01-01T00:00:00.000Z', equipe: m.equipe || '-', turno: m.turno || '-', conjuntoId: m.conjuntoId || null, data_ancora: m.data_ancora || null });
    }
    
    historico.push({
        data_inicio: hojeStr,
        timestamp: timestampAtual,
        equipe: m.equipe,
        turno: m.turno,
        conjuntoId: m.conjuntoId,
        data_ancora: dataAncora
    });
    m.historico_alocacao = historico;

    await window.supabaseClient.from('rh_colaboradores').update({
        data_ancora: dataAncora,
        historico_alocacao: historico
    }).eq('id', motId);

    alert("Ciclo salvo com sucesso!");
    window.fecharModalManual();
    window.renderizarAlocacao();
    if(typeof window.renderizarEscala === 'function') window.renderizarEscala();
};

window.abrirModalEscalaManual = function(id) {
    const m = motoristas.find(x => String(x.id) === String(id));
    if (!m) return;
    
    document.getElementById('manualMotId').value = m.id;
    document.getElementById('manualMotNome').innerText = m.nome;
    document.getElementById('manualMotEquipe').innerText = m.equipe || '-';
    document.getElementById('manualDataInicio').value = m.data_ancora ? m.data_ancora.split('T')[0] : '';
    
    const modal = document.getElementById('modalEscalaManual');
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('show');
    }
    
    if (typeof window.atualizarPreviewManual === 'function') window.atualizarPreviewManual();
};

window.fecharModalManual = function() {
    const modal = document.getElementById('modalEscalaManual');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('show');
    }
};

window.atualizarPreviewManual = function() {
    const dataStr = document.getElementById('manualDataInicio').value;
    const container = document.getElementById('previewManualContainer');
    if (!dataStr || !container) return;

    const motId = document.getElementById('manualMotId')?.value;
    const m = motoristas.find(x => String(x.id) === String(motId));
    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const is4x4 = isFilial6 && m && m.escala_trabalho === '4x4';
    const totalDiasCiclo = is4x4 ? 8 : 6;

    const dDate = new Date(dataStr + 'T00:00:00');
    let html = '';
    
    for (let i = 0; i < totalDiasCiclo; i++) {
        let current = new Date(dDate);
        current.setDate(current.getDate() + i);
        
        let isTrabalho = i < 4;
        let bg = isTrabalho ? 'rgba(59, 130, 246, 0.2)' : 'rgba(249, 115, 22, 0.2)';
        let color = isTrabalho ? '#93c5fd' : '#fb923c';
        let label = isTrabalho ? 'T' : 'F';
        
        html += `
            <div style="background: ${bg}; color: ${color}; padding: 8px 12px; border-radius: 6px; border: 1px solid ${color}; text-align: center; min-width: 45px;">
                <div style="font-size: 0.7rem; margin-bottom: 5px;">Dia ${i+1}</div>
                <div style="font-size: 1.2rem; font-weight: bold;">${label}</div>
            </div>
        `;
    }
    container.innerHTML = html;
};

// ============================================================================
// LÓGICA DO HISTÓRICO DE ESCALA (NOVA ABA)
// ============================================================================
window.renderizarHistoricoEscala = function() {
    let totalAlteracoes = 0;
    let motoristasAfetados = 0;
    
    let historicoMap = [];

    motoristas.forEach(m => {
        if (m.historico_alocacao && Array.isArray(m.historico_alocacao)) {
            const qtdAlteracoes = Math.max(0, m.historico_alocacao.length - 1);
            if (qtdAlteracoes > 0) {
                motoristasAfetados++;
                totalAlteracoes += qtdAlteracoes;
                
                const ultimaAcao = m.historico_alocacao[m.historico_alocacao.length - 1];
                
                historicoMap.push({
                    id: m.id,
                    nome: m.nome,
                    qtd: qtdAlteracoes,
                    ultimaData: ultimaAcao.data_inicio,
                    equipeAtual: m.equipe || '-',
                    conjuntoAtual: m.conjuntoId || 'Sem Conjunto'
                });
            }
        }
    });

    document.getElementById('kpiTotalAlteracoes').innerText = totalAlteracoes;
    document.getElementById('kpiMotoristasAlterados').innerText = motoristasAfetados;

    if (historicoMap.length > 0) {
        const topMotorista = [...historicoMap].sort((a, b) => b.qtd - a.qtd)[0];
        document.getElementById('kpiTopTrocado').innerHTML = `${topMotorista.nome}<br><span style="font-size:0.85rem; color:#64748b;">${topMotorista.qtd} trocas registradas</span>`;
    } else {
        document.getElementById('kpiTopTrocado').innerText = '-';
    }

    historicoMap.sort((a, b) => new Date(b.ultimaData) - new Date(a.ultimaData));
    window.dadosHistoricoMemoria = historicoMap;

    window.montarTabelaHistorico(historicoMap);
};

window.montarTabelaHistorico = function(lista) {
    const tbody = document.getElementById('tbHistoricoAlocacao');
    if (!tbody) return;

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #94a3b8; padding: 20px;">Nenhum histórico de alteração encontrado na base.</td></tr>';
        return;
    }

    let html = '';
    lista.forEach(h => {
        const dataFormatada = h.ultimaData.split('-').reverse().join('/');
        let eqStr = h.equipeAtual !== '-' ? `Eq: ${h.equipeAtual}` : 'Sem Eq';
        let cjStr = h.conjuntoAtual !== 'Sem Conjunto' ? `Cj: ${String(h.conjuntoAtual).padStart(2, '0')}` : 'S/ Conjunto';

        html += `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                <td style="font-weight: bold; color: #f8fafc; font-size: 1rem;">${h.nome}</td>
                <td style="text-align: center; color: #f59e0b; font-weight: 800; font-size: 1.1rem;">${h.qtd}</td>
                <td style="color: #94a3b8;"><i class="fas fa-calendar-alt"></i> ${dataFormatada}</td>
                <td>
                    <span style="background: rgba(59, 130, 246, 0.2); color: #93c5fd; padding: 4px 8px; border-radius: 4px; font-size: 0.8rem; font-weight: bold; margin-right: 5px;">${eqStr}</span>
                    <span style="background: rgba(16, 185, 129, 0.2); color: #6ee7b7; padding: 4px 8px; border-radius: 4px; font-size: 0.8rem; font-weight: bold;">${cjStr}</span>
                </td>
                <td style="text-align: right;">
                    <button class="btn-primary-blue" style="padding: 6px 12px; font-size: 0.8rem;" onclick="window.verLinhaTempoAlocacao('${h.id}')">
                        <i class="fas fa-stream"></i> Ver Timeline
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
};

window.filtrarTabelaHistorico = function() {
    const termo = document.getElementById('buscaHistoricoAlocacao').value.toLowerCase();
    const filtrados = window.dadosHistoricoMemoria.filter(h => h.nome.toLowerCase().includes(termo));
    window.montarTabelaHistorico(filtrados);
};

window.verLinhaTempoAlocacao = function(idMotorista) {
    const m = motoristas.find(x => String(x.id) === String(idMotorista));
    if (!m || !m.historico_alocacao) return;

    document.getElementById('ltNomeMotorista').innerText = m.nome;
    const container = document.getElementById('ltContainer');
    container.innerHTML = '';

    const historicoInvertido = [...m.historico_alocacao].sort((a, b) => new Date(b.timestamp || b.data_inicio) - new Date(a.timestamp || a.data_inicio));

    let html = '';
    historicoInvertido.forEach((reg, index) => {
        let isBase = (reg.data_inicio === '2020-01-01');
        let dataExibicao = isBase ? 'Registro Inicial (Base)' : reg.data_inicio.split('-').reverse().join('/');
        let iconeTime = isBase ? '<i class="fas fa-flag-checkered"></i>' : '<i class="fas fa-random"></i>';
        
        let eqStr = reg.equipe && reg.equipe !== '-' ? `Equipe ${reg.equipe}` : 'Sem Equipe';
        let cjStr = reg.conjuntoId ? `Conjunto ${String(reg.conjuntoId).padStart(2, '0')}` : 'Sem Conjunto';
        
        let turnoFormatado = reg.turno || '-';
        if (turnoFormatado !== '-') {
            let cl = window.getCiclos().find(c => c.dbValue === turnoFormatado);
            if (cl) {
                turnoFormatado = (['A','B','C'].includes(reg.equipe)) ? cl.labelDia : cl.labelNoite;
            }
        }

        let badgesExtras = '';
        if (reg.escala_trabalho) {
            const labelEsc = reg.escala_trabalho === '4x4' ? '4x4 Embarcado' : '4x2';
            badgesExtras += `<span class="timeline-badge" style="background: rgba(236, 72, 153, 0.2); color: #f9a8d4; border: 1px solid rgba(236, 72, 153, 0.4);">${labelEsc}</span>`;
        }
        if (reg.operacao_uf) {
            badgesExtras += `<span class="timeline-badge" style="background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.4);">Op: ${reg.operacao_uf}</span>`;
        }

        let corAviso = isBase ? '#64748b' : 'var(--ccol-blue-bright)';

        html += `
            <div class="timeline-item">
                <div class="timeline-date" style="color: ${corAviso};">${iconeTime} ${dataExibicao}</div>
                <div class="timeline-content">
                    <div style="margin-bottom: 5px;">
                        <span class="timeline-badge" style="background: rgba(168, 85, 247, 0.2); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.4);">${cjStr}</span>
                        <span class="timeline-badge" style="background: rgba(59, 130, 246, 0.2); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.4);">${eqStr}</span>
                        ${badgesExtras}
                    </div>
                    <div><strong style="color: #94a3b8; font-size: 0.8rem;">Horário do Turno:</strong> <span style="color: #fff; font-weight: bold;">${turnoFormatado}</span></div>
                    ${reg.data_ancora ? `<div style="margin-top: 5px;"><strong style="color: #94a3b8; font-size: 0.8rem;">Âncora do Ciclo:</strong> <span style="color: #4ade80;">${reg.data_ancora.split('-').reverse().join('/')}</span></div>` : ''}
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    document.getElementById('modalLinhaTempoAlocacao').style.display = 'flex';
};

window.fecharModalLinhaTempo = function() {
    document.getElementById('modalLinhaTempoAlocacao').style.display = 'none';
};