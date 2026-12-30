// ==================== modules/campo/operacional/operacional.js ====================

(function () {
    const state = {
        inicializado: false,
        carregando: false,
        filialId: null,
        dataRef: '',
        ups: [],
        upsCadastradas: [],
        fazendasMap: {},
        jornadas: [],
        ocorrencias: [],
        frentesProprias: [],
        gruas: [],
        colaboradoresCampo: [],
        alocacaoBaseMap: {},
        alocacaoDiariaMap: {},
        escalasDiaMap: {},
        ultimoAbastGruaMap: {},
        viagensRecentes: []
    };

    function getClient() {
        if (window.supabaseClient) return window.supabaseClient;
        if (typeof db !== 'undefined' && db.supabase) return db.supabase;
        return null;
    }

    function getFilialId() {
        if (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL') {
            return parseInt(currentUser.filial_id, 10);
        }
        return null;
    }

    function getUsuarioNome() {
        if (typeof currentUser !== 'undefined' && currentUser) {
            return currentUser.nome_completo || currentUser.nome || currentUser.username || 'Sistema';
        }
        return 'Sistema';
    }

    function getHojeISO() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function esc(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function norm(str) {
        return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    function fmtDataBR(iso) {
        if (!iso) return '--';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return y ? `${d}/${m}/${y}` : iso;
    }

    function fmtDataHoraBR(iso) {
        if (!iso) return '--';
        try {
            return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        } catch (_) {
            return iso;
        }
    }

    function fmtHorasMin(horasDec) {
        if (!horasDec || isNaN(horasDec) || horasDec <= 0) return '--';
        const h = Math.floor(horasDec);
        const m = Math.round((horasDec - h) * 60);
        if (h === 0) return `${m}m`;
        if (m === 0) return `${h}h`;
        return `${h}h ${String(m).padStart(2, '0')}m`;
    }

    function calcDifHoras(horaIni, horaFim) {
        if (!horaIni || !horaFim) return 0;
        const [h1, m1] = String(horaIni).split(':').map(Number);
        const [h2, m2] = String(horaFim).split(':').map(Number);
        if (isNaN(h1) || isNaN(h2)) return 0;
        let min1 = h1 * 60 + (m1 || 0);
        let min2 = h2 * 60 + (m2 || 0);
        if (min2 < min1) min2 += 24 * 60;
        return +(Math.max(0, min2 - min1) / 60).toFixed(2);
    }

    function notificar(msg, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else if (typeof Swal !== 'undefined') Swal.fire({ toast: true, position: 'top-end', icon: tipo, title: msg, showConfirmButton: false, timer: 2500, background: '#0f172a', color: '#f8fafc' });
    }

    // ==================== NAVEGAÇÃO DE ABAS ====================
    window.mudarAbaCampoOperacional = function (aba) {
        const abas = {
            ups: { div: 'abaCampoOpUps', btn: 'tabBtnOpUps' },
            equipes: { div: 'abaCampoOpEquipes', btn: 'tabBtnOpEquipes' },
            tempo: { div: 'abaCampoOpTempo', btn: 'tabBtnOpTempo' },
            diario: { div: 'abaCampoOpDiario', btn: 'tabBtnOpDiario' }
        };
        Object.keys(abas).forEach(k => {
            document.getElementById(abas[k].div)?.classList.toggle('hidden', k !== aba);
            const btn = document.getElementById(abas[k].btn);
            if (btn) {
                btn.className = k === aba
                    ? 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white transition flex items-center gap-2'
                    : 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
            }
        });
    };

    // ==================== CARREGAMENTO INTEGRADO ====================
    window.carregarDadosCampoOperacional = async function () {
        if (state.carregando) return;
        const client = getClient();
        if (!client) return;

        state.carregando = true;
        const ico = document.getElementById('icoSyncCampoOp');
        if (ico) ico.classList.add('fa-spin');

        const inpData = document.getElementById('campoOpDataRef');
        if (inpData && !inpData.value) inpData.value = getHojeISO();
        state.dataRef = inpData?.value || getHojeISO();
        state.filialId = getFilialId();

        const dataCorte7d = new Date();
        dataCorte7d.setDate(dataCorte7d.getDate() - 7);

        try {
            const addFilial = (q) => (state.filialId !== null ? q.eq('filial_id', state.filialId) : q);

            const [
                resUps, resUpsCad, resFazendas, resJor, resOcorr, resFrentes, resGruas,
                resAlocBase, resAlocDia, resEscalas, resComboio, resViagens, resSetores
            ] = await Promise.all([
                addFilial(client.from('campo_operacional_ups').select('*')).order('prioridade', { ascending: true }).order('id', { ascending: false }),
                addFilial(client.from('monitoramento_ups').select('id, codigo, fazenda_id, distancia_asfalto, distancia_terra, dmt_medio')).order('codigo', { ascending: true }),
                addFilial(client.from('monitoramento_fazendas').select('id, nome')).order('nome', { ascending: true }),
                addFilial(client.from('campo_operacional_jornadas').select('*')).order('data_ref', { ascending: false }).order('id', { ascending: false }).limit(60),
                addFilial(client.from('campo_operacional_ocorrencias').select('*')).order('data_hora', { ascending: false }).limit(80),
                addFilial(client.from('config_gruas').select('*').eq('tipo_frente', 'Propria')).order('ordem', { ascending: true }),
                addFilial(client.from('frotas_documentos').select('id, placa, apelido, marca_modelo, tipo_veiculo, ativo')).ilike('tipo_veiculo', 'grua'),
                addFilial(client.from('campo_alocacao_base').select('*')),
                addFilial(client.from('campo_alocacao_diaria').select('*').eq('data', state.dataRef)),
                addFilial(client.from('rh_escalas').select('colaborador_id, status, turno').eq('data', state.dataRef)),
                addFilial(client.from('logistica_abastecimentos_comboio').select('equipamento, data_hora, litros_abastecidos, horimetro_final')).eq('categoria', 'GRUA').order('data_hora', { ascending: false }).limit(80),
                addFilial(client.from('historico_viagens').select('id, frente, grua, filaCampoHoras, tempoCarregamentoHoras, volumeReal, created_at')).gte('created_at', dataCorte7d.toISOString()).limit(1000),
                addFilial(client.from('setores').select('id, nome'))
            ]);

            let colabs = [];
            if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
                colabs = await db.getColaboradores();
            } else {
                const { data } = await addFilial(client.from('colaboradores').select('id, nome, funcao, setor_id, status, ativo, cidade'));
                colabs = data || [];
            }

            const setoresMap = {};
            (resSetores.data || []).forEach(s => { setoresMap[String(s.id)] = s.nome; });

            state.fazendasMap = {};
            (resFazendas.data || []).forEach(f => { state.fazendasMap[String(f.id)] = f.nome; });

            state.upsCadastradas = (resUpsCad.data || []).map(u => ({
                ...u,
                fazenda_nome: state.fazendasMap[String(u.fazenda_id)] || ''
            }));

            state.ups = resUps.data || [];
            state.jornadas = resJor.data || [];
            state.ocorrencias = resOcorr.data || [];
            state.frentesProprias = (resFrentes.data || []).filter(f => f.ativo !== false);
            state.gruas = (resGruas.data || []).filter(g => g.ativo !== false);
            state.viagensRecentes = resViagens.data || [];

            state.colaboradoresCampo = (colabs || []).filter(c => {
                if (c.ativo === false || /inativo|desligado/i.test(String(c.status || ''))) return false;
                const setorNome = setoresMap[String(c.setor_id)] || c.setor || '';
                return norm(setorNome).includes('campo') && !norm(c.funcao).includes('supervisor');
            }).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

            state.alocacaoBaseMap = {};
            (resAlocBase.data || []).forEach(a => { state.alocacaoBaseMap[String(a.colaborador_id)] = a; });

            state.alocacaoDiariaMap = {};
            (resAlocDia.data || []).forEach(a => { state.alocacaoDiariaMap[String(a.colaborador_id)] = a; });

            state.escalasDiaMap = {};
            (resEscalas.data || []).forEach(e => { state.escalasDiaMap[String(e.colaborador_id)] = e; });

            state.ultimoAbastGruaMap = {};
            (resComboio.data || []).forEach(r => {
                const chave = String(r.equipamento || '').split(' - ')[0].trim().toUpperCase();
                if (chave && !state.ultimoAbastGruaMap[chave]) state.ultimoAbastGruaMap[chave] = r;
            });

            popularSelectsOperacional();
            atualizarKPIsOperacional();
            window.renderizarUpsOperacional();
            window.renderizarEquipesOperacional();
            renderizarJornadasOperacional();
            window.renderizarOcorrenciasOperacional();
        } catch (erro) {
            console.error('[Campo Operacional] Erro ao carregar:', erro);
            notificar('Erro ao carregar dados operacionais. Verifique se o SQL das tabelas foi executado.', 'error');
        } finally {
            state.carregando = false;
            if (ico) ico.classList.remove('fa-spin');
        }
    };

    function popularSelectsOperacional() {
        const optsFrente = '<option value="">Selecione a frente...</option>' +
            state.frentesProprias.map(f => `<option value="${f.id}" data-nome="${esc(f.frente)}">${f.ordem ? '[' + f.ordem + '] ' : ''}${esc(f.frente)}</option>`).join('');

        ['opUpFrente', 'opJorFrente', 'opOcorrFrente'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = optsFrente;
        });

        const filtroFrente = document.getElementById('opFiltroFrenteUp');
        if (filtroFrente) {
            filtroFrente.innerHTML = '<option value="">Todas as Frentes</option>' +
                state.frentesProprias.map(f => `<option value="${esc(f.frente)}">${esc(f.frente)}</option>`).join('');
        }

        const selGrua = document.getElementById('opUpGrua');
        if (selGrua) {
            selGrua.innerHTML = '<option value="">Selecione a grua...</option>' +
                state.gruas.map(g => {
                    const cod = g.apelido ? `${g.apelido} (${g.placa})` : g.placa;
                    return `<option value="${esc(cod)}">${esc(cod)}</option>`;
                }).join('');
        }

        const selUpCad = document.getElementById('opUpSelectCadastro');
        if (selUpCad) {
            selUpCad.innerHTML = '<option value="">-- Selecionar UP cadastrada (preenche Fazenda e DMT automaticamente) --</option>' +
                state.upsCadastradas.map(u => {
                    const dmt = Number(u.dmt_medio || 0).toFixed(1);
                    const faz = u.fazenda_nome ? ` — ${u.fazenda_nome}` : '';
                    return `<option value="${u.id}">${esc(u.codigo)}${esc(faz)} (DMT: ${dmt} km)</option>`;
                }).join('');
        }

        const dlUps = document.getElementById('listaUpsCadastradasOp');
        if (dlUps) {
            dlUps.innerHTML = state.upsCadastradas.map(u => `<option value="${esc(u.codigo)}">${esc(u.fazenda_nome || '')}</option>`).join('');
        }

        const lideres = state.colaboradoresCampo.filter(c => {
            const base = state.alocacaoBaseMap[String(c.id)];
            return norm(c.funcao).includes('lider') || Boolean(base?.atuando_como_lider);
        });
        const listaLider = lideres.length > 0 ? lideres : state.colaboradoresCampo;
        const optsLider = '<option value="">Selecione o líder...</option>' +
            listaLider.map(c => `<option value="${esc(c.nome)}">${esc(c.nome)} (${esc(c.funcao || '-')})</option>`).join('');

        ['opUpLider', 'opJorLider'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = optsLider;
        });
    }

    window.aoSelecionarUpCadastroOperacional = function () {
        const upCadId = document.getElementById('opUpSelectCadastro')?.value;
        const badge = document.getElementById('opUpDmtBadgeModal');
        if (!upCadId) {
            if (badge) badge.textContent = '';
            return;
        }
        const up = state.upsCadastradas.find(u => String(u.id) === String(upCadId));
        if (!up) return;

        document.getElementById('opUpCadastroId').value = up.id;
        document.getElementById('opUpCodigo').value = up.codigo || '';
        document.getElementById('opUpFazenda').value = up.fazenda_nome || '';
        document.getElementById('opUpAsfalto').value = Number(up.distancia_asfalto || 0).toFixed(2);
        document.getElementById('opUpTerra').value = Number(up.distancia_terra || 0).toFixed(2);
        document.getElementById('opUpDmt').value = Number(up.dmt_medio || 0).toFixed(2);
        if (badge) badge.textContent = `DMT: ${Number(up.dmt_medio || 0).toFixed(1)} km`;
    };

    window.recalcularDmtModalUpOp = function () {
        const asf = parseFloat(document.getElementById('opUpAsfalto')?.value) || 0;
        const ter = parseFloat(document.getElementById('opUpTerra')?.value) || 0;
        const inpDmt = document.getElementById('opUpDmt');
        if (inpDmt) inpDmt.value = (asf + ter).toFixed(2);
    };

    function getStatusEscalaColab(colabId) {
        const manual = state.escalasDiaMap[String(colabId)];
        if (manual) return manual.status;
        if (typeof window.calcularEscalaDiaAutomaticaRH === 'function') {
            const auto = window.calcularEscalaDiaAutomaticaRH(colabId, state.dataRef);
            if (auto) return auto.status;
        }
        return 'D';
    }

    function atualizarKPIsOperacional() {
        const ativas = state.ups.filter(u => u.status === 'EM_CARREGAMENTO');
        const prog = state.ups.filter(u => u.status === 'PROGRAMADA' || u.status === 'MOBILIZACAO');
        const cargasPrev = ativas.reduce((s, u) => s + (Number(u.cargas_previstas) || 0), 0);
        const cargasReal = ativas.reduce((s, u) => s + (Number(u.cargas_realizadas) || 0), 0);
        const volPrev = ativas.reduce((s, u) => s + (Number(u.volume_previsto_m3) || 0), 0);

        let dia = 0, noite = 0;
        state.colaboradoresCampo.forEach(c => {
            const st = getStatusEscalaColab(c.id);
            if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) dia++;
            else if (st === 'N') noite++;
        });

        const viagensValidas = state.viagensRecentes.filter(v => Number(v.filaCampoHoras) > 0 || Number(v.tempoCarregamentoHoras) > 0);
        const medFila = viagensValidas.length ? viagensValidas.reduce((s, v) => s + (Number(v.filaCampoHoras) || 0), 0) / viagensValidas.length : 0;
        const medCarga = viagensValidas.length ? viagensValidas.reduce((s, v) => s + (Number(v.tempoCarregamentoHoras) || 0), 0) / viagensValidas.length : 0;

        const jorHoje = state.jornadas.filter(j => String(j.data_ref).slice(0, 10) === state.dataRef);
        const jorAlerta = jorHoje.filter(j => calcDifHoras(j.saida_base, j.retorno_base) > 10).length;
        const bloqAbertos = state.ocorrencias.filter(o => o.status === 'ABERTO').length;

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('opKpiUpsAtivas', ativas.length);
        set('opKpiUpsProx', `${prog.length} na fila / mobiliz.`);
        set('opKpiEquipeHoje', dia + noite);
        set('opKpiEquipeTurnos', `Dia: ${dia} • Noite: ${noite}`);
        set('opKpiCargasProg', `${cargasReal}/${cargasPrev}`);
        set('opKpiVolumeProg', `${volPrev.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m³ ativos`);
        set('opKpiTempoCampo', fmtHorasMin(medFila + medCarga));
        set('opKpiTempoDetalhe', `Fila ${fmtHorasMin(medFila)} • Carga ${fmtHorasMin(medCarga)}`);
        set('opKpiJornadas', jorHoje.length);
        set('opKpiAlertasJornada', `${jorAlerta} acima de 10h`);
        set('opKpiBloqueios', bloqAbertos);
        set('opKpiOcorrTotal', `${state.ocorrencias.length} registros`);
    }

    // ==================== ABA 1: PROGRAMAÇÃO DE UPs ====================
    window.renderizarUpsOperacional = function () {
        const grid = document.getElementById('opGridUps');
        if (!grid) return;

        const busca = norm(document.getElementById('opBuscaUp')?.value);
        const stFiltro = document.getElementById('opFiltroStatusUp')?.value || '';
        const frFiltro = document.getElementById('opFiltroFrenteUp')?.value || '';

        const lista = state.ups.filter(u => {
            if (stFiltro && u.status !== stFiltro) return false;
            if (frFiltro && u.frente_nome !== frFiltro) return false;
            if (busca && !norm(`${u.codigo_up} ${u.fazenda} ${u.frente_nome} ${u.lider_nome} ${u.grua_codigo}`).includes(busca)) return false;
            return true;
        });

        if (!lista.length) {
            grid.innerHTML = `<div class="col-span-full bg-slate-900/70 border border-slate-800 rounded-xl p-8 text-center text-slate-400 text-xs">
                Nenhuma UP programada para os filtros selecionados. Clique em <strong>Programar UP</strong> para iniciar.
            </div>`;
            return;
        }

        const badgeStatus = {
            EM_CARREGAMENTO: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
            PROGRAMADA: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
            MOBILIZACAO: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
            CONCLUIDA: 'bg-slate-700/60 text-slate-300 border-slate-600'
        };
        const labelStatus = {
            EM_CARREGAMENTO: 'EM CARREGAMENTO',
            PROGRAMADA: 'PRÓXIMA UP',
            MOBILIZACAO: 'MOBILIZAÇÃO',
            CONCLUIDA: 'CONCLUÍDA'
        };

        grid.innerHTML = lista.map(u => {
            const pct = u.cargas_previstas > 0 ? Math.min(100, Math.round((u.cargas_realizadas / u.cargas_previstas) * 100)) : 0;
            const dmt = Number(u.dmt_medio || 0);
            const infoDmt = dmt > 0
                ? `<span class="px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 text-[10px] font-bold">DMT: ${dmt.toFixed(1)} km</span>`
                : '';
            const chk = (ok, txt) => `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${ok ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' : 'bg-slate-950 text-slate-500 border-slate-800'}"><i class="fas ${ok ? 'fa-check' : 'fa-clock'} mr-1"></i>${txt}</span>`;

            return `
            <div class="bg-slate-900/90 border ${u.status === 'EM_CARREGAMENTO' ? 'border-emerald-500/45' : 'border-slate-800'} rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div class="space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono font-bold">#${u.prioridade || 1}</span>
                                <h4 class="text-base font-extrabold text-white">${esc(u.codigo_up)}</h4>
                                ${infoDmt}
                            </div>
                            <div class="text-xs text-slate-400 mt-0.5">${esc(u.fazenda || 'Fazenda não informada')}</div>
                        </div>
                        <span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold shrink-0 ${badgeStatus[u.status] || badgeStatus.PROGRAMADA}">
                            ${labelStatus[u.status] || u.status}
                        </span>
                    </div>

                    <div class="grid grid-cols-2 gap-2 text-xs bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
                        <div><span class="text-[10px] text-slate-500 block">FRENTE</span><strong class="text-emerald-300">${esc(u.frente_nome || '-')}</strong></div>
                        <div><span class="text-[10px] text-slate-500 block">GRUA</span><strong class="text-amber-300">${esc(u.grua_codigo || '-')}</strong></div>
                        <div class="col-span-2"><span class="text-[10px] text-slate-500 block">LÍDER RESPONSÁVEL</span><strong class="text-white">${esc(u.lider_nome || 'Não definido')}</strong></div>
                    </div>

                    <div>
                        <div class="flex justify-between text-[11px] font-bold mb-1">
                            <span class="text-slate-300">Cargas: <strong class="text-white">${u.cargas_realizadas || 0} / ${u.cargas_previstas || 0}</strong></span>
                            <span class="text-emerald-400">${pct}% (${Number(u.volume_previsto_m3 || 0).toLocaleString('pt-BR')} m³)</span>
                        </div>
                        <div class="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                            <div class="h-full bg-emerald-500 transition-all" style="width:${pct}%"></div>
                        </div>
                    </div>

                    <div class="flex flex-wrap gap-1">
                        ${chk(u.chk_estrada, 'Estrada')}
                        ${chk(u.chk_comboio, 'Comboio')}
                        ${chk(u.chk_equipe, 'Equipe')}
                        ${chk(u.chk_grua, 'Grua')}
                    </div>

                    <div class="text-[11px] text-slate-400 flex justify-between">
                        <span><i class="fas fa-sign-in-alt text-sky-400 mr-1"></i>Entr: ${fmtDataHoraBR(u.data_entrada_prevista)}</span>
                        <span><i class="fas fa-flag-checkered text-amber-400 mr-1"></i>Térm: ${fmtDataHoraBR(u.previsao_termino)}</span>
                    </div>
                    ${u.observacoes ? `<div class="text-[11px] text-slate-300 bg-slate-950/50 rounded p-2 border border-slate-800/80">${esc(u.observacoes)}</div>` : ''}
                </div>

                <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-800">
                    <div class="flex items-center gap-1">
                        <button onclick="window.incrementarCargaUpOperacional(${u.id}, 1)" class="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold" title="Adicionar +1 carga realizada">
                            +1 Carga
                        </button>
                        ${u.status === 'PROGRAMADA' ? `<button onclick="window.alterarStatusUpOperacional(${u.id}, 'EM_CARREGAMENTO')" class="px-2.5 py-1 rounded bg-sky-600/20 hover:bg-sky-600/40 border border-sky-500/40 text-sky-300 text-[11px] font-bold">Iniciar UP</button>` : ''}
                        ${u.status === 'EM_CARREGAMENTO' ? `<button onclick="window.alterarStatusUpOperacional(${u.id}, 'CONCLUIDA')" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold">Concluir</button>` : ''}
                    </div>
                    <div class="flex items-center gap-1">
                        <button onclick="window.abrirModalUpOperacional(${u.id})" class="p-1.5 rounded bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 text-xs" title="Editar"><i class="fas fa-edit"></i></button>
                        <button onclick="window.excluirUpOperacional(${u.id})" class="p-1.5 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-xs" title="Excluir"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>`;
        }).join('');
    };

    // ==================== ABA 2: EQUIPES, LÍDERES & GRUAS ====================
    window.renderizarEquipesOperacional = function () {
        const grid = document.getElementById('opGridEquipesFrentes');
        const lbl = document.getElementById('opEquipesDataLabel');
        if (lbl) lbl.textContent = fmtDataBR(state.dataRef);
        if (!grid) return;

        const busca = norm(document.getElementById('opBuscaEquipe')?.value);
        if (!state.frentesProprias.length) {
            grid.innerHTML = '<div class="col-span-full p-8 text-center text-slate-400 text-xs bg-slate-900/70 rounded-xl border border-slate-800">Nenhuma Frente Própria cadastrada em config_gruas.</div>';
            return;
        }

        grid.innerHTML = state.frentesProprias.map(f => {
            const upAtiva = state.ups.find(u => u.frente_nome === f.frente && u.status === 'EM_CARREGAMENTO');
            const proxUp = state.ups.find(u => u.frente_nome === f.frente && u.status === 'PROGRAMADA');

            const membros = state.colaboradoresCampo.filter(c => {
                const dia = state.alocacaoDiariaMap[String(c.id)];
                const base = state.alocacaoBaseMap[String(c.id)];
                const fId = dia?.frente_id ?? base?.frente_id;
                const f2Id = dia?.frente_2_id ?? base?.frente_2_id;
                if (String(fId) !== String(f.id) && String(f2Id) !== String(f.id)) return false;
                if (busca && !norm(`${c.nome} ${c.funcao} ${f.frente} ${dia?.grua_codigo || base?.grua_codigo || ''}`).includes(busca)) return false;
                return true;
            }).map(c => {
                const dia = state.alocacaoDiariaMap[String(c.id)];
                const base = state.alocacaoBaseMap[String(c.id)];
                const isLider = norm(c.funcao).includes('lider') || Boolean(dia?.atuando_como_lider ?? base?.atuando_como_lider);
                const grua = isLider ? '' : (dia?.grua_codigo || base?.grua_codigo || '');
                const st = getStatusEscalaColab(c.id);
                return { colab: c, isLider, grua, st };
            }).sort((a, b) => (b.isLider ? 1 : 0) - (a.isLider ? 1 : 0) || (a.colab.nome || '').localeCompare(b.colab.nome || ''));

            const turnoDia = membros.filter(m => ['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(m.st));
            const turnoNoite = membros.filter(m => m.st === 'N');

            const renderMembro = (m) => {
                const chaveGrua = m.grua ? m.grua.split('(')[0].trim().toUpperCase() : '';
                const ultAbast = chaveGrua ? state.ultimoAbastGruaMap[chaveGrua] : null;
                const infoComboio = ultAbast
                    ? `<span class="text-[9.5px] text-emerald-400" title="Último abastecimento no comboio"><i class="fas fa-gas-pump mr-0.5"></i>${Number(ultAbast.litros_abastecidos || 0).toFixed(0)}L</span>`
                    : '';

                return `<div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${m.isLider ? 'bg-amber-500/10 border-amber-500/35' : 'bg-slate-950/70 border-slate-800'} text-[11px]">
                    <div class="min-w-0">
                        <div class="font-bold text-white truncate flex items-center gap-1">
                            ${m.isLider ? '<i class="fas fa-crown text-amber-400 text-[10px]"></i>' : ''}
                            ${esc(m.colab.nome)}
                        </div>
                        <div class="text-[10px] text-slate-400 truncate">${esc(m.colab.funcao || '-')} ${m.colab.cidade ? '• ' + esc(m.colab.cidade) : ''}</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${infoComboio}
                        ${m.grua ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">${esc(m.grua)}</span>` : ''}
                    </div>
                </div>`;
            };

            return `
            <div class="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div class="px-4 py-3 bg-slate-950/80 border-b border-slate-800">
                    <div class="flex items-center justify-between gap-2">
                        <h4 class="font-extrabold text-emerald-400 text-sm">${f.ordem ? `[${f.ordem}] ` : ''}${esc(f.frente)}</h4>
                        <span class="text-[11px] font-bold text-slate-300">Dia: ${turnoDia.length} • Noite: ${turnoNoite.length}</span>
                    </div>
                    <div class="flex flex-wrap gap-1.5 mt-1.5 text-[10.5px]">
                        <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                            UP Ativa: ${upAtiva ? esc(upAtiva.codigo_up) : 'Nenhuma'}
                        </span>
                        ${proxUp ? `<span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">Próx: ${esc(proxUp.codigo_up)}</span>` : ''}
                    </div>
                </div>
                <div class="p-3 space-y-3">
                    <div>
                        <div class="text-[10px] font-bold uppercase text-blue-400 mb-1.5"><i class="fas fa-sun mr-1"></i>Turno Dia (${turnoDia.length})</div>
                        <div class="space-y-1">${turnoDia.length ? turnoDia.map(renderMembro).join('') : '<p class="text-[11px] text-slate-500 italic">Sem equipe escalada no Dia.</p>'}</div>
                    </div>
                    <div>
                        <div class="text-[10px] font-bold uppercase text-purple-400 mb-1.5"><i class="fas fa-moon mr-1"></i>Turno Noite (${turnoNoite.length})</div>
                        <div class="space-y-1">${turnoNoite.length ? turnoNoite.map(renderMembro).join('') : '<p class="text-[11px] text-slate-500 italic">Sem equipe escalada na Noite.</p>'}</div>
                    </div>
                </div>
            </div>`;
        }).join('');
    };

    // ==================== ABA 3: TEMPO DE CAMPO ====================
    function renderizarJornadasOperacional() {
        const boxResumo = document.getElementById('opResumoTemposViagens');
        if (boxResumo) {
            const vValidas = state.viagensRecentes.filter(v => Number(v.filaCampoHoras) > 0 || Number(v.tempoCarregamentoHoras) > 0);
            const medFila = vValidas.length ? vValidas.reduce((s, v) => s + (Number(v.filaCampoHoras) || 0), 0) / vValidas.length : 0;
            const medCarga = vValidas.length ? vValidas.reduce((s, v) => s + (Number(v.tempoCarregamentoHoras) || 0), 0) / vValidas.length : 0;
            const vol7d = state.viagensRecentes.reduce((s, v) => s + (Number(v.volumeReal) || 0), 0);

            boxResumo.innerHTML = `
                <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
                    <div class="text-[10.5px] uppercase font-bold text-amber-400">Espera Média no Campo (7 dias)</div>
                    <div class="text-xl font-extrabold text-white mt-1">${fmtHorasMin(medFila)}</div>
                    <div class="text-[10px] text-slate-400">Base: ${vValidas.length} viagens registradas</div>
                </div>
                <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
                    <div class="text-[10.5px] uppercase font-bold text-emerald-400">Tempo Médio de Carregamento (7 dias)</div>
                    <div class="text-xl font-extrabold text-white mt-1">${fmtHorasMin(medCarga)}</div>
                    <div class="text-[10px] text-slate-400">Total Campo (Fila+Carga): ${fmtHorasMin(medFila + medCarga)}</div>
                </div>
                <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
                    <div class="text-[10.5px] uppercase font-bold text-sky-400">Volume Escoado (Últimos 7 dias)</div>
                    <div class="text-xl font-extrabold text-white mt-1">${vol7d.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m³</div>
                    <div class="text-[10px] text-slate-400">${state.viagensRecentes.length} viagens no período</div>
                </div>`;
        }

        const tbody = document.getElementById('opTbodyJornadas');
        if (!tbody) return;
        if (!state.jornadas.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum apontamento de tempo de campo registrado ainda.</td></tr>';
            return;
        }

        tbody.innerHTML = state.jornadas.map(j => {
            const totalCampo = calcDifHoras(j.saida_base, j.retorno_base);
            const totalCarga = calcDifHoras(j.inicio_carga, j.fim_carga);
            const alerta = totalCampo > 10 ? 'text-rose-400 font-extrabold' : 'text-emerald-400 font-bold';

            return `<tr class="hover:bg-slate-800/40">
                <td class="px-3.5 py-2.5 whitespace-nowrap">
                    <div class="text-white font-bold">${fmtDataBR(j.data_ref)}</div>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">${esc(j.turno)}</span>
                </td>
                <td class="px-3.5 py-2.5">
                    <div class="text-emerald-300 font-bold">${esc(j.frente_nome || '-')}</div>
                    <div class="text-[10px] text-slate-400">${esc(j.codigo_up || '-')}</div>
                </td>
                <td class="px-3.5 py-2.5">
                    <div class="text-white font-semibold">${esc(j.lider_nome || '-')}</div>
                    <div class="text-[10px] text-slate-400 truncate max-w-[200px]">${esc(j.equipe_resumo || '')}</div>
                </td>
                <td class="px-3.5 py-2.5 text-center font-mono text-slate-200">${esc(j.saida_base || '--')} → ${esc(j.retorno_base || '--')}</td>
                <td class="px-3.5 py-2.5 text-center font-mono text-slate-300">
                    ${esc(j.inicio_carga || '--')} → ${esc(j.fim_carga || '--')}
                    ${totalCarga > 0 ? `<div class="text-[10px] text-sky-300">(${fmtHorasMin(totalCarga)})</div>` : ''}
                </td>
                <td class="px-3.5 py-2.5 text-center ${alerta}">${totalCampo > 0 ? fmtHorasMin(totalCampo) : 'Em campo'}</td>
                <td class="px-3.5 py-2.5">
                    ${Number(j.horas_improdutivas) > 0 ? `<span class="text-amber-300 font-bold">${j.horas_improdutivas}h</span> — ` : ''}
                    <span class="text-slate-400">${esc(j.motivo_parada || '-')}</span>
                </td>
                <td class="px-3.5 py-2.5 text-right">
                    <button onclick="window.excluirJornadaOperacional(${j.id})" class="p-1.5 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-xs"><i class="fas fa-trash"></i></button>
                </td>
            </tr>`;
        }).join('');
    }

    // ==================== ABA 4: DIÁRIO DE CAMPO ====================
    window.renderizarOcorrenciasOperacional = function () {
        const box = document.getElementById('opListaOcorrencias');
        if (!box) return;

        const tipoF = document.getElementById('opFiltroTipoOcorr')?.value || '';
        const stF = document.getElementById('opFiltroStatusOcorr')?.value || '';

        const lista = state.ocorrencias.filter(o => (!tipoF || o.tipo === tipoF) && (!stF || o.status === stF));
        if (!lista.length) {
            box.innerHTML = '<div class="p-8 text-center text-slate-400 text-xs bg-slate-900/70 rounded-xl border border-slate-800">Nenhum registro encontrado no diário de campo.</div>';
            return;
        }

        const sevCls = {
            BAIXA: 'bg-slate-800 text-slate-300 border-slate-700',
            MEDIA: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
            ALTA: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
            CRITICA: 'bg-rose-600/25 text-rose-300 border-rose-500/50'
        };

        box.innerHTML = lista.map(o => `
            <div class="bg-slate-900/90 border ${o.status === 'ABERTO' && o.severidade === 'CRITICA' ? 'border-rose-500/50' : 'border-slate-800'} rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div class="space-y-1">
                    <div class="flex flex-wrap items-center gap-2 text-[11px]">
                        <span class="px-2 py-0.5 rounded border font-bold ${sevCls[o.severidade] || sevCls.MEDIA}">${esc(o.severidade)}</span>
                        <span class="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">${esc(o.tipo.replace('_', ' '))}</span>
                        <span class="text-emerald-300 font-bold">${esc(o.frente_nome || 'Geral')}${o.codigo_up ? ' • ' + esc(o.codigo_up) : ''}</span>
                        <span class="text-slate-400">• ${fmtDataHoraBR(o.data_hora)} (${esc(o.turno)})</span>
                    </div>
                    <p class="text-xs text-slate-200 leading-relaxed">${esc(o.descricao)}</p>
                    <div class="text-[10.5px] text-slate-500">Registrado por: ${esc(o.criado_por || '-')} ${o.status === 'RESOLVIDO' ? `• Resolvido por ${esc(o.resolvido_por || '-')}` : ''}</div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    ${o.status === 'ABERTO'
                        ? `<button onclick="window.resolverOcorrenciaOperacional(${o.id})" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-bold"><i class="fas fa-check mr-1"></i>Resolver</button>`
                        : '<span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold">Resolvido</span>'}
                    <button onclick="window.excluirOcorrenciaOperacional(${o.id})" class="p-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-xs"><i class="fas fa-trash"></i></button>
                </div>
            </div>`).join('');
    };

    // ==================== MODAIS & CRUD ====================
    window.abrirModalUpOperacional = function (id = null) {
        document.getElementById('formCampoOpUp')?.reset();
        document.getElementById('opUpId').value = '';
        document.getElementById('opUpCadastroId').value = '';
        document.getElementById('opUpSelectCadastro').value = '';
        const badge = document.getElementById('opUpDmtBadgeModal');
        if (badge) badge.textContent = '';

        const up = id ? state.ups.find(u => String(u.id) === String(id)) : null;

        if (up) {
            document.getElementById('opModalUpTitulo').innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar UP ${esc(up.codigo_up)}`;
            document.getElementById('opUpId').value = up.id;
            document.getElementById('opUpCadastroId').value = up.up_cadastro_id || '';
            document.getElementById('opUpSelectCadastro').value = up.up_cadastro_id || '';
            document.getElementById('opUpCodigo').value = up.codigo_up || '';
            document.getElementById('opUpFazenda').value = up.fazenda || '';
            document.getElementById('opUpAsfalto').value = Number(up.distancia_asfalto || 0).toFixed(2);
            document.getElementById('opUpTerra').value = Number(up.distancia_terra || 0).toFixed(2);
            document.getElementById('opUpDmt').value = Number(up.dmt_medio || 0).toFixed(2);
            document.getElementById('opUpStatus').value = up.status || 'PROGRAMADA';
            document.getElementById('opUpFrente').value = up.frente_id || '';
            document.getElementById('opUpGrua').value = up.grua_codigo || '';
            document.getElementById('opUpLider').value = up.lider_nome || '';
            document.getElementById('opUpVolume').value = up.volume_previsto_m3 || 0;
            document.getElementById('opUpCargasPrev').value = up.cargas_previstas || 0;
            document.getElementById('opUpCargasReal').value = up.cargas_realizadas || 0;
            document.getElementById('opUpPrioridade').value = up.prioridade || 1;
            document.getElementById('opUpEntradaPrev').value = up.data_entrada_prevista ? String(up.data_entrada_prevista).slice(0, 16) : '';
            document.getElementById('opUpTerminoPrev').value = up.previsao_termino ? String(up.previsao_termino).slice(0, 16) : '';
            document.getElementById('opUpChkEstrada').checked = Boolean(up.chk_estrada);
            document.getElementById('opUpChkComboio').checked = Boolean(up.chk_comboio);
            document.getElementById('opUpChkEquipe').checked = Boolean(up.chk_equipe);
            document.getElementById('opUpChkGrua').checked = Boolean(up.chk_grua);
            document.getElementById('opUpObs').value = up.observacoes || '';
        } else {
            document.getElementById('opModalUpTitulo').innerHTML = '<i class="fas fa-map-marked-alt text-emerald-400"></i> Programar UP / Carregamento';
        }

        const m = document.getElementById('modalCampoOpUp');
        m.classList.remove('hidden'); m.classList.add('flex');
    };

    window.fecharModalUpOperacional = function () {
        const m = document.getElementById('modalCampoOpUp');
        m.classList.add('hidden'); m.classList.remove('flex');
    };

    window.salvarUpOperacional = async function (event) {
        event.preventDefault();
        const client = getClient();
        if (!client) return;

        const id = document.getElementById('opUpId').value;
        const upCadId = document.getElementById('opUpCadastroId').value;
        const selFrente = document.getElementById('opUpFrente');
        const frenteId = selFrente.value ? Number(selFrente.value) : null;
        const frenteNome = selFrente.selectedIndex > 0 ? selFrente.options[selFrente.selectedIndex].getAttribute('data-nome') : null;
        const usuario = getUsuarioNome();
        const asf = parseFloat(document.getElementById('opUpAsfalto').value) || 0;
        const ter = parseFloat(document.getElementById('opUpTerra').value) || 0;

        const payload = {
            filial_id: state.filialId,
            up_cadastro_id: upCadId ? Number(upCadId) : null,
            codigo_up: document.getElementById('opUpCodigo').value.trim().toUpperCase(),
            fazenda: document.getElementById('opUpFazenda').value.trim() || null,
            distancia_asfalto: asf,
            distancia_terra: ter,
            dmt_medio: +(asf + ter).toFixed(2),
            status: document.getElementById('opUpStatus').value,
            frente_id: frenteId,
            frente_nome: frenteNome,
            grua_codigo: document.getElementById('opUpGrua').value || null,
            lider_nome: document.getElementById('opUpLider').value || null,
            volume_previsto_m3: parseFloat(document.getElementById('opUpVolume').value) || 0,
            cargas_previstas: parseInt(document.getElementById('opUpCargasPrev').value, 10) || 0,
            cargas_realizadas: parseInt(document.getElementById('opUpCargasReal').value, 10) || 0,
            prioridade: parseInt(document.getElementById('opUpPrioridade').value, 10) || 1,
            data_entrada_prevista: document.getElementById('opUpEntradaPrev').value || null,
            previsao_termino: document.getElementById('opUpTerminoPrev').value || null,
            chk_estrada: document.getElementById('opUpChkEstrada').checked,
            chk_comboio: document.getElementById('opUpChkComboio').checked,
            chk_equipe: document.getElementById('opUpChkEquipe').checked,
            chk_grua: document.getElementById('opUpChkGrua').checked,
            observacoes: document.getElementById('opUpObs').value.trim() || null,
            updated_by: usuario,
            updated_at: new Date().toISOString()
        };
        if (!id) payload.created_by = usuario;

        const res = id
            ? await client.from('campo_operacional_ups').update(payload).eq('id', id)
            : await client.from('campo_operacional_ups').insert([payload]);

        if (res.error) { notificar('Erro ao salvar UP: ' + res.error.message, 'error'); return; }
        window.fecharModalUpOperacional();
        notificar('Programação de UP salva!', 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.incrementarCargaUpOperacional = async function (id, delta) {
        const up = state.ups.find(u => u.id === id);
        if (!up) return;
        const client = getClient();
        const novo = Math.max(0, (Number(up.cargas_realizadas) || 0) + delta);
        await client.from('campo_operacional_ups').update({ cargas_realizadas: novo, updated_at: new Date().toISOString() }).eq('id', id);
        await window.carregarDadosCampoOperacional();
    };

    window.alterarStatusUpOperacional = async function (id, novoStatus) {
        const client = getClient();
        const upd = { status: novoStatus, updated_by: getUsuarioNome(), updated_at: new Date().toISOString() };
        if (novoStatus === 'EM_CARREGAMENTO') upd.data_entrada_real = new Date().toISOString();
        await client.from('campo_operacional_ups').update(upd).eq('id', id);
        notificar(`UP atualizada para ${novoStatus.replace('_', ' ')}.`, 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.excluirUpOperacional = async function (id) {
        if (!confirm('Deseja remover esta UP da programação?')) return;
        await getClient().from('campo_operacional_ups').delete().eq('id', id);
        await window.carregarDadosCampoOperacional();
    };

    window.abrirModalJornadaOperacional = function () {
        document.getElementById('formCampoOpJornada')?.reset();
        document.getElementById('opJorData').value = state.dataRef || getHojeISO();
        const m = document.getElementById('modalCampoOpJornada');
        m.classList.remove('hidden'); m.classList.add('flex');
    };

    window.fecharModalJornadaOperacional = function () {
        const m = document.getElementById('modalCampoOpJornada');
        m.classList.add('hidden'); m.classList.remove('flex');
    };

    window.salvarJornadaOperacional = async function (event) {
        event.preventDefault();
        const selFrente = document.getElementById('opJorFrente');
        const payload = {
            filial_id: state.filialId,
            data_ref: document.getElementById('opJorData').value,
            turno: document.getElementById('opJorTurno').value,
            codigo_up: document.getElementById('opJorUp').value.trim().toUpperCase() || null,
            frente_id: selFrente.value ? Number(selFrente.value) : null,
            frente_nome: selFrente.selectedIndex > 0 ? selFrente.options[selFrente.selectedIndex].getAttribute('data-nome') : null,
            lider_nome: document.getElementById('opJorLider').value || null,
            equipe_resumo: document.getElementById('opJorEquipe').value.trim() || null,
            saida_base: document.getElementById('opJorSaidaBase').value || null,
            chegada_up: document.getElementById('opJorChegadaUp').value || null,
            inicio_carga: document.getElementById('opJorIniCarga').value || null,
            fim_carga: document.getElementById('opJorFimCarga').value || null,
            retorno_base: document.getElementById('opJorRetornoBase').value || null,
            horas_improdutivas: parseFloat(document.getElementById('opJorHorasParadas').value) || 0,
            motivo_parada: document.getElementById('opJorMotivoParada').value.trim() || null,
            created_by: getUsuarioNome()
        };
        const { error } = await getClient().from('campo_operacional_jornadas').insert([payload]);
        if (error) { notificar('Erro ao salvar apontamento: ' + error.message, 'error'); return; }
        window.fecharModalJornadaOperacional();
        notificar('Tempo de campo registrado!', 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.excluirJornadaOperacional = async function (id) {
        if (!confirm('Remover este apontamento?')) return;
        await getClient().from('campo_operacional_jornadas').delete().eq('id', id);
        await window.carregarDadosCampoOperacional();
    };

    window.abrirModalOcorrenciaOperacional = function () {
        document.getElementById('formCampoOpOcorrencia')?.reset();
        const m = document.getElementById('modalCampoOpOcorrencia');
        m.classList.remove('hidden'); m.classList.add('flex');
    };

    window.fecharModalOcorrenciaOperacional = function () {
        const m = document.getElementById('modalCampoOpOcorrencia');
        m.classList.add('hidden'); m.classList.remove('flex');
    };

    window.salvarOcorrenciaOperacional = async function (event) {
        event.preventDefault();
        const selFrente = document.getElementById('opOcorrFrente');
        const payload = {
            filial_id: state.filialId,
            tipo: document.getElementById('opOcorrTipo').value,
            severidade: document.getElementById('opOcorrSev').value,
            turno: document.getElementById('opOcorrTurno').value,
            frente_nome: selFrente.selectedIndex > 0 ? selFrente.options[selFrente.selectedIndex].getAttribute('data-nome') : 'Geral',
            codigo_up: document.getElementById('opOcorrUp').value.trim().toUpperCase() || null,
            descricao: document.getElementById('opOcorrDesc').value.trim(),
            criado_por: getUsuarioNome()
        };
        const { error } = await getClient().from('campo_operacional_ocorrencias').insert([payload]);
        if (error) { notificar('Erro ao registrar no diário: ' + error.message, 'error'); return; }
        window.fecharModalOcorrenciaOperacional();
        notificar('Registro salvo no Diário de Campo!', 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.resolverOcorrenciaOperacional = async function (id) {
        await getClient().from('campo_operacional_ocorrencias').update({
            status: 'RESOLVIDO',
            resolvido_por: getUsuarioNome(),
            resolvido_em: new Date().toISOString()
        }).eq('id', id);
        notificar('Ocorrência marcada como resolvida!', 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.excluirOcorrenciaOperacional = async function (id) {
        if (!confirm('Excluir este registro do diário?')) return;
        await getClient().from('campo_operacional_ocorrencias').delete().eq('id', id);
        await window.carregarDadosCampoOperacional();
    };

    // ==================== BOLETIM WHATSAPP ====================
    window.copiarBoletimWhatsAppOperacional = function () {
        const ativas = state.ups.filter(u => u.status === 'EM_CARREGAMENTO');
        const prox = state.ups.filter(u => u.status === 'PROGRAMADA' || u.status === 'MOBILIZACAO');
        const abertas = state.ocorrencias.filter(o => o.status === 'ABERTO');

        const linhas = [
            `🚜 *BOLETIM OPERACIONAL DE CAMPO — ${fmtDataBR(state.dataRef)}*`,
            ``,
            `📍 *UPs EM CARREGAMENTO (${ativas.length}):*`,
            ...(ativas.length ? ativas.map(u => `• *${u.codigo_up}* (${u.frente_nome || '-'}${Number(u.dmt_medio) > 0 ? ' • DMT ' + Number(u.dmt_medio).toFixed(1) + 'km' : ''}) — Grua: ${u.grua_codigo || '-'} | Líder: ${u.lider_nome || '-'} | Cargas: ${u.cargas_realizadas || 0}/${u.cargas_previstas || 0}`) : ['• Nenhuma UP ativa']),
            ``,
            `🗓️ *PRÓXIMAS UPs PROGRAMADAS (${prox.length}):*`,
            ...(prox.length ? prox.map(u => `• *${u.codigo_up}* (${u.frente_nome || '-'}) — Prev: ${fmtDataHoraBR(u.data_entrada_prevista)}`) : ['• Nenhuma programada']),
            ``,
            `⚠️ *BLOQUEIOS / PENDÊNCIAS ABERTAS (${abertas.length}):*`,
            ...(abertas.length ? abertas.map(o => `• [${o.severidade}] ${o.frente_nome || 'Geral'}: ${o.descricao}`) : ['• Sem pendências abertas'])
        ];

        const texto = linhas.join('\n');
        navigator.clipboard?.writeText(texto).then(() => notificar('Boletim copiado para o WhatsApp!', 'success')).catch(() => prompt('Copie o boletim:', texto));
    };

    window.initCampoOperacional = async function () {
        state.inicializado = true;
        await window.carregarDadosCampoOperacional();
    };
})();