// ==================== MÓDULO: ALOCAÇÃO GERAL E HISTÓRICO ====================

window.dadosHistoricoMemoria = []; 
window.mapaFrotasAlocacao = {};
window.mapaFrotasAlocacaoCarregado = false;
window.letrasRHEscalaAlocacao = [];
window.letrasRHEscalaAlocacaoMap = {};
window.letrasRHEscalaCarregadas = false;

// ==================== IDENTIFICAÇÃO SEGURA DO USUÁRIO LOGADO ====================
window.obterUsuarioLogadoAlocacao = function() {
    if (window.currentUser) {
        const n = window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || window.currentUser.email;
        if (n && String(n).trim() !== '') return String(n).trim();
    }
    try {
        const sessaoStr = localStorage.getItem('ccol_user_session');
        if (sessaoStr) {
            const u = JSON.parse(sessaoStr);
            const n = u.nome_completo || u.nome || u.username || u.email;
            if (n && String(n).trim() !== '') return String(n).trim();
        }
    } catch (e) {}
    const elNome = document.getElementById('loggedUserName');
    if (elNome && elNome.innerText && elNome.innerText.trim() !== '' && elNome.innerText.trim() !== 'USUARIO') {
        return elNome.innerText.trim();
    }
    return 'CCOL';
};

// ==================== PERGUNTAR DATA DE VIGÊNCIA (A PARTIR DE QUANDO) ====================
window.perguntarDataVigenciaAlocacao = async function(titulo, subtitulo) {
    const hoje = new Date();
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;

    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: titulo || 'A partir de qual data?',
            html: `
                <p style="font-size: 0.85rem; color: #94a3b8; margin-bottom: 12px;">${subtitulo || 'Os dias anteriores a esta data serão preservados com a escala/horário antigo.'}</p>
                <input type="date" id="swalDataVigenciaAloc" value="${hojeIso}" style="width: 100%; background: #0f172a; color: #fff; border: 1px solid #3b82f6; border-radius: 6px; padding: 10px; font-size: 0.95rem; color-scheme: dark;">
            `,
            showCancelButton: true,
            confirmButtonText: 'Confirmar Alteração',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#10b981',
            background: '#1e293b',
            color: '#fff',
            preConfirm: () => {
                const val = document.getElementById('swalDataVigenciaAloc')?.value;
                if (!val) {
                    Swal.showValidationMessage('Selecione a data de vigência.');
                    return false;
                }
                return val;
            },
            didOpen: () => {
                const c = document.querySelector('.swal2-container');
                if (c) c.style.zIndex = '99999';
            }
        });
        return res.isConfirmed ? res.value : null;
    }

    const resp = prompt(`${titulo}\n${subtitulo}\nInforme a data (AAAA-MM-DD):`, hojeIso);
    if (!resp || !/^\d{4}-\d{2}-\d{2}$/.test(resp.trim())) return null;
    return resp.trim();
};

// ==================== CONGELAR DIAS ANTERIORES À DATA DE VIGÊNCIA ====================
window.congelarDiasPassadosRHEscala = async function(cfgAnt, m, usuario, dataVigenciaStr) {
    if (!window.supabaseClient || !cfgAnt || !cfgAnt.data_ancora || !m || !m.id) return;

    try {
        const dtVigencia = dataVigenciaStr
            ? new Date(String(dataVigenciaStr).split('T')[0] + 'T00:00:00')
            : new Date();
        dtVigencia.setHours(0, 0, 0, 0);

        const diaAnteriorVigencia = new Date(dtVigencia);
        diaAnteriorVigencia.setDate(diaAnteriorVigencia.getDate() - 1);

        // Congela desde o 1º dia do mês anterior até 1 dia antes da vigência
        const inicioMesAnterior = new Date(dtVigencia.getFullYear(), dtVigencia.getMonth() - 1, 1);
        const dtAncora = new Date(String(cfgAnt.data_ancora).split('T')[0] + 'T00:00:00');
        let dtInicio = dtAncora > inicioMesAnterior ? new Date(dtAncora) : new Date(inicioMesAnterior);

        if (m.data_admissao) {
            const dtAdm = new Date(String(m.data_admissao).split('T')[0] + 'T00:00:00');
            if (dtAdm > dtInicio) dtInicio = new Date(dtAdm);
        }

        if (dtInicio > diaAnteriorVigencia) return;

        const filialId = cfgAnt.filial_id || m.filial_id || (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL' ? parseInt(window.currentUser.filial_id, 10) : null);
        const modelo = cfgAnt.modelo_escala || '4x2';
        const turnoTipo = cfgAnt.turno_tipo || 'D';
        const jornada = cfgAnt.jornada_horas || '12h';
        const horario = cfgAnt.horario || '06:00-18:00';
        const agora = new Date().toISOString();
        const vigFmt = dataVigenciaStr ? dataVigenciaStr.split('-').reverse().join('/') : '-';

        const registrosCongelar = [];
        let cursor = new Date(dtInicio);

        while (cursor <= diaAnteriorVigencia) {
            const yyyy = cursor.getFullYear();
            const mm = String(cursor.getMonth() + 1).padStart(2, '0');
            const dd = String(cursor.getDate()).padStart(2, '0');
            const dataStr = `${yyyy}-${mm}-${dd}`;
            const dow = cursor.getDay();
            const diffDias = Math.floor((cursor - dtAncora) / (1000 * 60 * 60 * 24));

            let status = turnoTipo;
            if (modelo === '5x2') {
                status = (dow === 0 || dow === 6) ? 'F' : (turnoTipo || 'T');
            } else if (modelo === '6x1') {
                status = (dow === 0) ? 'DSR' : (turnoTipo || 'T');
            } else if (modelo === '4x2') {
                const pos = ((diffDias % 6) + 6) % 6;
                status = pos < 4 ? turnoTipo : 'F';
            } else if (modelo === '4x4') {
                const pos = ((diffDias % 8) + 8) % 8;
                status = pos < 4 ? turnoTipo : 'F';
            } else if (modelo === '12x36') {
                const pos = ((diffDias % 2) + 2) % 2;
                status = pos === 0 ? turnoTipo : 'F';
            } else if (modelo === '6x2') {
                const pos = ((diffDias % 8) + 8) % 8;
                status = pos < 6 ? (turnoTipo || 'M') : 'F';
            }

            const isFolga = ['F', 'DSR', 'FER'].includes(status);

            registrosCongelar.push({
                filial_id: filialId,
                colaborador_id: String(m.id),
                data: dataStr,
                status: status,
                jornada_horas: isFolga ? '-' : jornada,
                modelo_escala: modelo,
                turno: isFolga ? null : horario,
                observacao: `Histórico preservado (vigência nova em ${vigFmt})`,
                updated_by: usuario,
                updated_at: agora
            });

            cursor.setDate(cursor.getDate() + 1);
        }

        if (registrosCongelar.length > 0) {
            await window.supabaseClient
                .from('rh_escalas')
                .upsert(registrosCongelar, { onConflict: 'colaborador_id,data', ignoreDuplicates: true });
        }
    } catch (errCong) {
        console.warn('[Alocação] Aviso ao congelar dias passados:', errCong);
    }
};

// ==================== CARREGAR LETRAS DISPONÍVEIS DO MENU ESCALA RH ====================
window.carregarLetrasRHEscalaAlocacao = async function() {
    if (!window.supabaseClient) return;
    try {
        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
            ? parseInt(window.currentUser.filial_id, 10)
            : null;

        let q = window.supabaseClient.from('rh_escalas_letras').select('*').order('letra', { ascending: true });
        if (filialId !== null) q = q.eq('filial_id', filialId);

        const { data, error } = await q;
        if (!error && data) {
            window.letrasRHEscalaAlocacao = data;
            const mapa = {};
            data.forEach(l => {
                if (l.letra) mapa[String(l.letra).trim().toUpperCase()] = l;
            });
            window.letrasRHEscalaAlocacaoMap = mapa;
            window.letrasRHEscalaCarregadas = true;

            if (document.getElementById('alocacaoList')) {
                window.renderizarAlocacao();
            }
        }
    } catch (e) {
        console.warn('Não foi possível carregar letras de rh_escalas_letras:', e);
    }
};

// ==================== SINCRONIZAÇÃO AUTOMÁTICA CCOL -> RH ESCALAS ====================
window.sincronizarMotoristaParaRHEscala = async function(m, acao = 'ALOCACAO_CCOL', obs = '', dataVigenciaStr = null) {
    if (!window.supabaseClient || !m || !m.id) return;

    try {
        const eq = window.getEq ? window.getEq(m) : (m.equipe || '-').trim().toUpperCase();
        const cfgLetra = window.letrasRHEscalaAlocacaoMap[eq] || null;
        const isNoite = ['D', 'E', 'F'].includes(eq);
        const letra = (eq && eq !== '-') ? eq : null;

        const modelo = m.escala_trabalho || (cfgLetra ? cfgLetra.modelo_escala : '4x2');
        const jornada = ['4x2', '4x4', '12x36'].includes(modelo) ? '12h' : '8h';

        let turnoTipo = isNoite ? 'N' : 'D';
        if (modelo === '5x2' || modelo === '6x1') turnoTipo = 'T';

        const hojeStr = new Date().toISOString().split('T')[0];
        const vigencia = dataVigenciaStr || hojeStr;
        const vigenciaFmt = vigencia.split('-').reverse().join('/');
        const dataAncora = (cfgLetra && cfgLetra.data_inicio)
            ? cfgLetra.data_inicio
            : (m.data_ancora ? String(m.data_ancora).split('T')[0] : vigencia);

        let horario = isNoite ? '18:00-06:00' : '06:00-18:00';
        if (m.turno && m.turno !== '-') {
            const cMatch = typeof window.getCiclos === 'function'
                ? window.getCiclos().find(c => c.dbValue === m.turno)
                : null;
            if (cMatch) {
                const lbl = isNoite ? cMatch.labelNoite : cMatch.labelDia;
                horario = lbl.replace(/\s*às\s*/i, '-');
            } else if (m.turno.includes('-')) {
                const partes = m.turno.split('-').map(p => p.trim());
                horario = isNoite ? `${partes[1]}-${partes[0]}` : `${partes[0]}-${partes[1]}`;
            }
        } else if (cfgLetra && cfgLetra.horario) {
            horario = cfgLetra.horario;
        }

        const filialId = m.filial_id || (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL' ? parseInt(window.currentUser.filial_id, 10) : null);
        const usuario = window.obterUsuarioLogadoAlocacao();
        const agora = new Date().toISOString();

        // 1. Busca configuração anterior
        const { data: cfgAnt } = await window.supabaseClient
            .from('rh_escalas_config')
            .select('*')
            .eq('colaborador_id', String(m.id))
            .maybeSingle();

        // 2. CONGELA os dias anteriores à data de vigência com a escala/horário anterior
        if (cfgAnt) {
            await window.congelarDiasPassadosRHEscala(cfgAnt, m, usuario, vigencia);
        }

        // 3. Salva nova configuração contínua
        const payloadConfig = {
            filial_id: filialId,
            colaborador_id: String(m.id),
            letra: letra,
            modelo_escala: modelo,
            jornada_horas: jornada,
            horario: horario,
            turno_tipo: turnoTipo,
            data_ancora: dataAncora,
            respeitar_feriados: cfgLetra ? Boolean(cfgLetra.respeitar_feriados) : false,
            updated_by: usuario,
            updated_at: agora
        };

        await window.supabaseClient
            .from('rh_escalas_config')
            .upsert(payloadConfig, { onConflict: 'colaborador_id' });

        // 4. Registra auditoria no histórico do RH com a data de vigência e o usuário
        await window.supabaseClient
            .from('rh_escalas_historico')
            .insert([{
                filial_id: filialId,
                colaborador_id: String(m.id),
                colaborador_nome: m.nome || '',
                funcao: m.funcao || 'Motorista',
                data_escala: vigencia,
                acao: acao,
                status_anterior: cfgAnt ? `${cfgAnt.letra ? '[' + cfgAnt.letra + '] ' : ''}${cfgAnt.modelo_escala} (${cfgAnt.horario})` : null,
                status_novo: `${letra ? '[' + letra + '] ' : ''}${modelo} (${horario})`,
                jornada_anterior: cfgAnt?.jornada_horas || null,
                jornada_nova: jornada,
                turno_anterior: cfgAnt?.horario || null,
                turno_novo: horario,
                modelo_escala: modelo,
                observacao: `${obs || 'Alocação Geral CCOL'} • Vigente a partir de ${vigenciaFmt}`,
                alterado_por: usuario,
                alterado_em: agora
            }]);
    } catch (errSync) {
        console.warn('[Alocação -> RH Escala] Aviso na sincronização:', errSync);
    }
};

window.carregarMapaFrotasAlocacao = async function() {
    if (window.mapaFrotasAlocacaoCarregado || !window.supabaseClient) return;
    window.mapaFrotasAlocacaoCarregado = true;

    try {
        let query = window.supabaseClient
            .from('frotas_documentos')
            .select('placa, apelido, numero_go');

        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }

        const { data, error } = await query;
        if (!error && data) {
            const mapa = {};
            data.forEach(f => {
                const num = String(f.apelido || f.numero_go || '').trim().toUpperCase();
                if (f.placa && num) {
                    const placaRaw = String(f.placa).trim().toUpperCase();
                    const placaNorm = placaRaw.replace(/[^A-Z0-9]/g, '');
                    mapa[placaRaw] = num;
                    if (placaNorm) mapa[placaNorm] = num;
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
    if (!window.letrasRHEscalaCarregadas) {
        window.carregarLetrasRHEscalaAlocacao();
    }

    if (typeof window.renderizarIndicadorTrocaTurno === 'function') window.renderizarIndicadorTrocaTurno();
    
    const tbody = document.getElementById('alocacaoList');
    if (!tbody) return;

    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');
    const totalColunas = isFilial6 ? 6 : 5;

    const trCabecalho = document.getElementById('trCabecalhoAlocacao');
    if (trCabecalho) {
        trCabecalho.innerHTML = isFilial6 ? `
            <th>Motorista</th>
            <th>Letra / Equipe (RH)</th>
            <th>Tipo de Escala</th>
            <th>Operação</th>
            <th>Horário / Turno</th>
            <th>Conjunto / Frota</th>
        ` : `
            <th>Motorista</th>
            <th>Letra / Equipe (RH)</th>
            <th>Tipo de Escala</th>
            <th>Horário / Turno</th>
            <th>Conjunto / Frota</th>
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

        const placaUpper = placa.toUpperCase();
        const placaNorm = placaUpper.replace(/[^A-Z0-9]/g, '');

        let numFrota = '';
        if (typeof cam === 'object') {
            numFrota = cam.numero_frota || cam.frota || cam.numeroFrota || '';
        }
        if (!numFrota && window.mapaFrotasAlocacao) {
            numFrota = window.mapaFrotasAlocacao[placaNorm] || window.mapaFrotasAlocacao[placaUpper] || '';
        }
        if (!numFrota && typeof window.frotasManutencao !== 'undefined' && Array.isArray(window.frotasManutencao)) {
            const fMatch = window.frotasManutencao.find(f => f.cavalo && String(f.cavalo).toUpperCase().replace(/[^A-Z0-9]/g, '') === placaNorm);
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

    const letrasBaseDisponiveis = (window.letrasRHEscalaAlocacao && window.letrasRHEscalaAlocacao.length > 0)
        ? window.letrasRHEscalaAlocacao
        : [
            { letra: 'A', modelo_escala: '4x2', data_inicio: '' },
            { letra: 'B', modelo_escala: '4x2', data_inicio: '' },
            { letra: 'C', modelo_escala: '4x2', data_inicio: '' },
            { letra: 'D', modelo_escala: '4x2', data_inicio: '' },
            { letra: 'E', modelo_escala: '4x2', data_inicio: '' },
            { letra: 'F', modelo_escala: '4x2', data_inicio: '' }
        ];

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
                            <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px;">
                                ${badgeHorario}
                                ${tituloConjunto}
                                ${selectTurnoGlobal}
                            </div>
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
        
        let isNoite = ['D', 'E', 'F'].includes(eq);
        let turnoDisplay = '';
        if (['A', 'B', 'C'].includes(eq)) turnoDisplay = '<span style="color: #fbbf24; font-size: 0.75rem;">☀️ Turno Dia</span>';
        else if (['D', 'E', 'F'].includes(eq)) turnoDisplay = '<span style="color: #93c5fd; font-size: 0.75rem;">🌙 Turno Noite</span>';

        let equipeSelectOptions = `<option value="-" ${eq === '-' ? 'selected' : ''}>Sem Letra</option>`;
        let letraEncontrada = false;
        letrasBaseDisponiveis.forEach(l => {
            const cod = String(l.letra).trim().toUpperCase();
            if (cod === eq) letraEncontrada = true;
            const periodoTxt = ['D', 'E', 'F'].includes(cod) ? 'Noite' : (cod === 'ADM' ? 'Adm' : 'Dia');
            const dtBaseTxt = l.data_inicio ? ` • Base ${l.data_inicio.split('-').reverse().slice(0, 2).join('/')}` : '';
            equipeSelectOptions += `<option value="${cod}" ${eq === cod ? 'selected' : ''}>Letra ${cod} (${periodoTxt}${dtBaseTxt})</option>`;
        });
        if (eq !== '-' && !letraEncontrada) {
            equipeSelectOptions += `<option value="${eq}" selected>Letra ${eq}</option>`;
        }

        let equipeSelect = `
            <div style="display: flex; align-items: center; justify-content: flex-start;">
                ${posicaoTag}
                <select class="select-aloc-equipe select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="flex: 1; min-width: 145px; font-weight: bold; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; padding: 6px;">
                    ${equipeSelectOptions}
                </select>
            </div>`;

        const escalaAtual = m.escala_trabalho || (window.letrasRHEscalaAlocacaoMap[eq]?.modelo_escala) || '4x2';
        const corBordaEscala = escalaAtual === '4x4' ? 'rgba(168, 85, 247, 0.7)' : 'rgba(255,255,255,0.1)';
        const corTextoEscala = escalaAtual === '4x4' ? '#d8b4fe' : '#e2e8f0';

        let selectEscalaHtml = `
            <select class="select-aloc-escala select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; font-weight: bold; color: ${corTextoEscala}; background: rgba(0,0,0,0.3); border: 1px solid ${corBordaEscala}; border-radius: 4px; padding: 6px;">
                <option value="4x2" ${escalaAtual === '4x2' ? 'selected' : ''}>4x2 (4 Trab / 2 Folgas)</option>
                <option value="4x4" ${escalaAtual === '4x4' ? 'selected' : ''}>4x4 (4 Trab / 4 Folgas)</option>
                <option value="12x36" ${escalaAtual === '12x36' ? 'selected' : ''}>12x36 (1 Trab / 1 Folga)</option>
                <option value="5x2" ${escalaAtual === '5x2' ? 'selected' : ''}>5x2 (Seg a Sex)</option>
                <option value="6x1" ${escalaAtual === '6x1' ? 'selected' : ''}>6x1 (Folga Dom)</option>
                <option value="6x2" ${escalaAtual === '6x2' ? 'selected' : ''}>6x2 (6 Trab / 2 Folgas)</option>
            </select>
        `;

        let colunaOperacaoFilial6 = '';
        if (isFilial6) {
            const operacaoAtual = m.operacao_uf || '';
            const corBordaOperacao = operacaoAtual === 'BA' ? 'rgba(16, 185, 129, 0.7)' : (operacaoAtual === 'MG' ? 'rgba(245, 158, 11, 0.7)' : 'rgba(255,255,255,0.1)');
            const corTextoOperacao = operacaoAtual === 'BA' ? '#6ee7b7' : (operacaoAtual === 'MG' ? '#fcd34d' : '#e2e8f0');

            colunaOperacaoFilial6 = `
                <td style="padding: 10px; vertical-align: middle; width: 9%;">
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
        
        let conjuntoSelect = `<select class="select-aloc-conjunto select-turno" data-id="${m.id}" ${isBlocked ? 'disabled' : ''} style="width: 100%; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; padding: 6px;">
            <option value="">Não Alocado</option>
            ${isBlocked ? '' : conjuntos.map(c => `<option value="${c.id}" ${String(m.conjuntoId) === String(c.id) ? 'selected' : ''}>${getNomeConjuntoDisplay(c)}</option>`).join('')}
        </select>`;
        
        let bgRow = 'transparent';
        if (!isBlocked) {
            if (['A', 'B', 'C'].includes(eq)) bgRow = 'rgba(253, 230, 138, 0.05)';
            else if (['D', 'E', 'F'].includes(eq)) bgRow = 'rgba(191, 219, 254, 0.05)';
        }
        
        let flagStatusRH = '';
        if (m.status === 'Férias') flagStatusRH = ' <span style="font-size:0.6rem; background:#f59e0b; color:#fff; padding:2px 4px; border-radius:3px;">FÉRIAS</span>';
        if (m.status === 'Afastado') flagStatusRH = ' <span style="font-size:0.6rem; background:#ef4444; color:#fff; padding:2px 4px; border-radius:3px;">AFASTADO</span>';

        html += `<tr style="${isBlocked ? 'background-color: rgba(239, 68, 68, 0.1);' : `background-color: ${bgRow};`} border-bottom: 1px solid rgba(255,255,255,0.05);">
            <td style="padding: 12px 15px; vertical-align: middle; width: 20%;">
                <div style="${isBlocked ? 'color: #ef4444;' : 'color: #f8fafc;'} font-weight: 800; font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${m.nome}${flagStatusRH}</div>
                ${turnoDisplay}
            </td>
            <td style="padding: 10px; vertical-align: middle; width: 24%;">${equipeSelect}</td>
            <td style="padding: 10px; vertical-align: middle; width: 15%;">${selectEscalaHtml}</td>
            ${colunaOperacaoFilial6}
            <td style="padding: 10px; vertical-align: middle; width: 15%;">${turnoSelect}</td>
            <td style="padding: 10px; vertical-align: middle; width: 20%;">${conjuntoSelect}</td>
        </tr>`;
    });

    tbody.innerHTML = html;

    document.querySelectorAll('.select-aloc-equipe, .select-aloc-turno, .select-aloc-conjunto, .select-aloc-escala, .select-aloc-operacao').forEach(el => el.addEventListener('change', window.updateAlocacao));
    
    document.querySelectorAll('.select-turno-global').forEach(el => el.addEventListener('change', async (e) => {
        const conjuntoId = e.target.dataset.conjunto;
        const novoTurnoDbValue = e.target.value;
        if (!novoTurnoDbValue) return;

        const cicloInfo = window.getCiclos().find(c => c.dbValue === novoTurnoDbValue);
        const dataVigencia = await window.perguntarDataVigenciaAlocacao(
            `Mudar Horário do Conjunto ${conjuntoId}`,
            `Novo início: <strong>${cicloInfo ? cicloInfo.base : novoTurnoDbValue}</strong>. Escolha a partir de qual data o novo horário entra em vigor:`
        );
        if (!dataVigencia) {
            e.target.value = ""; 
            return;
        }

        try {
            e.target.disabled = true;
            const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();
            const usuarioAtual = window.obterUsuarioLogadoAlocacao();
            const motsToUpdate = motoristas.filter(m => String(m.conjuntoId) === String(conjuntoId));
            
            for (let m of motsToUpdate) {
                let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];
                const eqMot = window.getEq(m);
                const cfgLetra = window.letrasRHEscalaAlocacaoMap[eqMot] || null;
                const dataAncoraMantida = (cfgLetra && cfgLetra.data_inicio) ? cfgLetra.data_inicio : (m.data_ancora || dataVigencia);

                if (historico.length === 0) {
                    historico.push({
                        data_inicio: '2020-01-01',
                        timestamp: '2020-01-01T00:00:00.000Z',
                        equipe: m.equipe || '-',
                        turno: m.turno || '-',
                        conjuntoId: m.conjuntoId || null,
                        data_ancora: dataAncoraMantida,
                        escala_trabalho: m.escala_trabalho || '4x2',
                        operacao_uf: m.operacao_uf || null,
                        alterado_por: 'Sistema'
                    });
                }
                
                historico.push({
                    data_inicio: dataVigencia,
                    timestamp: timestampAtual,
                    equipe: m.equipe,
                    turno: novoTurnoDbValue,
                    conjuntoId: m.conjuntoId,
                    data_ancora: dataAncoraMantida,
                    escala_trabalho: m.escala_trabalho || '4x2',
                    operacao_uf: m.operacao_uf || null,
                    alterado_por: usuarioAtual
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
                } else {
                    await window.sincronizarMotoristaParaRHEscala(m, 'ALTERACAO_HORARIO', `Mudança de turno do Conjunto ${conjuntoId} para ${cicloInfo ? cicloInfo.base : novoTurnoDbValue}`, dataVigencia);
                }
            }
            
            alert(`Horário atualizado em lote a partir de ${dataVigencia.split('-').reverse().join('/')}! Os dias anteriores foram preservados.`);
            window.renderizarAlocacao();
            if (typeof window.renderizarEscala === 'function') window.renderizarEscala();
        } catch (err) {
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

    const mudouLetra = select.classList.contains('select-aloc-equipe');
    const mudouTurno = select.classList.contains('select-aloc-turno');
    const mudouEscala = select.classList.contains('select-aloc-escala');
    const cfgLetra = window.letrasRHEscalaAlocacaoMap[novaEquipe] || null;

    let novaEscala = selectEscala ? selectEscala.value : (m.escala_trabalho || '4x2');
    if (mudouLetra && cfgLetra && cfgLetra.modelo_escala) {
        novaEscala = cfgLetra.modelo_escala;
        if (selectEscala) selectEscala.value = novaEscala;
    }

    const novaOperacao = selectOperacao ? (selectOperacao.value || null) : (m.operacao_uf || null);
    const hojeStr = new Date().toISOString().split('T')[0];

    // Se alterou Horário, Letra ou Escala, pergunta a partir de qual data entra em vigor
    let dataVigencia = hojeStr;
    if (mudouTurno || mudouLetra || mudouEscala) {
        const tipoMudanca = mudouTurno ? 'Horário / Turno' : (mudouLetra ? 'Letra / Equipe' : 'Tipo de Escala');
        const escolhida = await window.perguntarDataVigenciaAlocacao(
            `Alterar ${tipoMudanca} — ${m.nome}`,
            `Informe a partir de qual data esta mudança entra em vigor. Todos os dias anteriores ficarão preservados na escala antiga.`
        );
        if (!escolhida) {
            window.renderizarAlocacao(); // Reverte visualmente se cancelar
            return;
        }
        dataVigencia = escolhida;
    }

    const timestampAtual = window.obterDataHoraLocalParaDB ? window.obterDataHoraLocalParaDB() : new Date().toISOString();
    const usuarioAtual = window.obterUsuarioLogadoAlocacao();
    let historico = Array.isArray(m.historico_alocacao) ? [...m.historico_alocacao] : [];

    const dataAncoraFinal = (cfgLetra && cfgLetra.data_inicio)
        ? cfgLetra.data_inicio
        : (m.data_ancora || dataVigencia);

    if (historico.length === 0) {
        const regBase = {
            data_inicio: '2020-01-01',
            timestamp: '2020-01-01T00:00:00.000Z',
            equipe: m.equipe || '-',
            turno: m.turno || '-',
            conjuntoId: m.conjuntoId || null,
            data_ancora: dataAncoraFinal,
            escala_trabalho: m.escala_trabalho || '4x2',
            alterado_por: 'Sistema'
        };
        if (isFilial6) regBase.operacao_uf = m.operacao_uf || null;
        historico.push(regBase);
    }

    const novoRegistro = {
        data_inicio: dataVigencia,
        timestamp: timestampAtual,
        equipe: novaEquipe,
        turno: novoTurno,
        conjuntoId: novoConjuntoId,
        data_ancora: dataAncoraFinal,
        escala_trabalho: novaEscala,
        alterado_por: usuarioAtual
    };
    if (isFilial6) novoRegistro.operacao_uf = novaOperacao;
    historico.push(novoRegistro);

    m.equipe = novaEquipe;
    m.turno = novoTurno;
    m.conjuntoId = novoConjuntoId;
    m.data_ancora = dataAncoraFinal;
    m.escala_trabalho = novaEscala;
    if (isFilial6) m.operacao_uf = novaOperacao;
    m.historico_alocacao = historico;

    select.disabled = true;

    const payloadUpdate = {
        equipe: novaEquipe,
        turno: novoTurno,
        conjuntoId: novoConjuntoId ? novoConjuntoId : null, 
        data_ancora: dataAncoraFinal,
        escala_trabalho: novaEscala,
        historico_alocacao: historico
    };
    if (isFilial6) payloadUpdate.operacao_uf = novaOperacao;

    try {
        const { error } = await window.supabaseClient.from('rh_colaboradores').update(payloadUpdate).eq('id', motoristaId);

        if (error) {
            console.error("ERRO DO SUPABASE:", error);
            alert("Erro ao salvar no banco de dados!\nMotivo: " + error.message);
            select.disabled = false;
            return;
        }

        const acaoHist = mudouTurno ? 'ALTERACAO_HORARIO' : 'CCOL_ALOCACAO';
        const extraLog = isFilial6 ? ` / Op:${novaOperacao || '-'}` : '';
        await window.sincronizarMotoristaParaRHEscala(m, acaoHist, `Alocação CCOL: Letra ${novaEquipe} / Escala ${novaEscala} / Conj ${novoConjuntoId || 'S/F'}${extraLog}`, dataVigencia);

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Logística', 'Alocação', `Alocação atualizada: ${m.nome} (Letra:${novaEquipe} / Esc:${novaEscala} / Vigência:${dataVigencia})`, 'Info');
        }

        select.disabled = false;
        window.renderizarAlocacao();
        if (typeof window.renderizarEscala === 'function') window.renderizarEscala();
    } catch (error) {
        console.error("Erro inesperado no Javascript:", error);
        alert("Erro ao atualizar alocação. Verifique o console.");
        select.disabled = false;
    }
};

// ============================================================================
// LÓGICA DO HISTÓRICO DE ESCALA (ABA 2)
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
                    ultimoUsuario: ultimaAcao.alterado_por || '-',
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
        let eqStr = h.equipeAtual !== '-' ? `Letra: ${h.equipeAtual}` : 'Sem Letra';
        let cjStr = h.conjuntoAtual !== 'Sem Conjunto' ? `Cj: ${String(h.conjuntoAtual).padStart(2, '0')}` : 'S/ Conjunto';

        html += `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                <td style="font-weight: bold; color: #f8fafc; font-size: 1rem;">${h.nome}</td>
                <td style="text-align: center; color: #f59e0b; font-weight: 800; font-size: 1.1rem;">${h.qtd}</td>
                <td style="color: #94a3b8;">
                    <div><i class="fas fa-calendar-alt"></i> Vigência: ${dataFormatada}</div>
                    ${h.ultimoUsuario && h.ultimoUsuario !== '-' ? `<div style="font-size:0.75rem; color:#60a5fa;"><i class="fas fa-user"></i> ${h.ultimoUsuario}</div>` : ''}
                </td>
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
    historicoInvertido.forEach((reg) => {
        let isBase = (reg.data_inicio === '2020-01-01');
        let dataExibicao = isBase ? 'Registro Inicial (Base)' : `Vigente a partir de ${reg.data_inicio.split('-').reverse().join('/')}`;
        let iconeTime = isBase ? '<i class="fas fa-flag-checkered"></i>' : '<i class="fas fa-random"></i>';
        
        let eqStr = reg.equipe && reg.equipe !== '-' ? `Letra ${reg.equipe}` : 'Sem Letra';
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
            badgesExtras += `<span class="timeline-badge" style="background: rgba(236, 72, 153, 0.2); color: #f9a8d4; border: 1px solid rgba(236, 72, 153, 0.4);">${reg.escala_trabalho}</span>`;
        }
        if (reg.operacao_uf) {
            badgesExtras += `<span class="timeline-badge" style="background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.4);">Op: ${reg.operacao_uf}</span>`;
        }

        let corAviso = isBase ? '#64748b' : 'var(--ccol-blue-bright)';
        let autorHtml = reg.alterado_por
            ? `<div style="margin-top: 5px;"><strong style="color: #94a3b8; font-size: 0.8rem;">Alterado por:</strong> <span style="color: #60a5fa; font-weight: bold;"><i class="fas fa-user"></i> ${reg.alterado_por}</span></div>`
            : '';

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
                    ${reg.data_ancora ? `<div style="margin-top: 5px;"><strong style="color: #94a3b8; font-size: 0.8rem;">Ciclo Base da Letra:</strong> <span style="color: #4ade80;">${reg.data_ancora.split('-').reverse().join('/')}</span></div>` : ''}
                    ${autorHtml}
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