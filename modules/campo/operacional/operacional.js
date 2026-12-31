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
        fazendasLista: [],
        planejamento: [],
        planejamentoNovos: [],
        planejamentoConflitos: [],
        planejamentoArquivoNome: '',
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

    function fmtNumBR(val, dec = 2) {
        if (val === null || val === undefined || val === '' || isNaN(Number(val))) return '-';
        return Number(val).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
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
        else alert(msg);
    }

    // Garante que a biblioteca SheetJS (XLSX) esteja disponível
    async function garantirXLSX() {
        if (typeof window.XLSX !== 'undefined') return window.XLSX;
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
            script.onload = () => resolve(window.XLSX);
            script.onerror = () => reject(new Error('Não foi possível carregar a biblioteca XLSX.'));
            document.head.appendChild(script);
        });
    }

    // ==================== HELPER: GARANTIR FAZENDA E UP NO CADASTRO ====================
    async function garantirUpNoCadastro(client, codigoUp, nomeFazenda, asfalto, terra, dmt) {
        const codLimpo = String(codigoUp || '').trim().toUpperCase();
        if (!codLimpo) return null;

        const existente = state.upsCadastradas.find(u => String(u.codigo || '').trim().toUpperCase() === codLimpo);
        if (existente) return existente.id;

        const fazNomeLimpo = String(nomeFazenda || '').trim() || 'FAZENDA NÃO INFORMADA';
        let fazObj = state.fazendasLista.find(f => norm(f.nome) === norm(fazNomeLimpo));

        if (!fazObj) {
            const payloadFaz = { nome: fazNomeLimpo };
            if (state.filialId !== null) payloadFaz.filial_id = state.filialId;
            const { data: novaFaz, error: errFaz } = await client
                .from('monitoramento_fazendas')
                .insert([payloadFaz])
                .select('id, nome')
                .single();
            if (!errFaz && novaFaz) {
                fazObj = novaFaz;
                state.fazendasLista.push(novaFaz);
                state.fazendasMap[String(novaFaz.id)] = novaFaz.nome;
            }
        }

        if (!fazObj) return null;

        const asf = Number(asfalto) || 0;
        const ter = Number(terra) || 0;
        const dmtFinal = Number(dmt) > 0 ? Number(dmt) : +(asf + ter).toFixed(2);

        const payloadUp = {
            codigo: codLimpo,
            fazenda_id: fazObj.id,
            distancia_asfalto: asf,
            distancia_terra: ter,
            dmt_medio: dmtFinal
        };
        if (state.filialId !== null) payloadUp.filial_id = state.filialId;

        const { data: novaUp, error: errUp } = await client
            .from('monitoramento_ups')
            .insert([payloadUp])
            .select('id, codigo, fazenda_id, distancia_asfalto, distancia_terra, dmt_medio')
            .single();

        if (!errUp && novaUp) {
            state.upsCadastradas.push({ ...novaUp, fazenda_nome: fazObj.nome });
            return novaUp.id;
        }
        return null;
    }

    // ==================== NAVEGAÇÃO DE ABAS ====================
    window.mudarAbaCampoOperacional = function (aba) {
        const abas = {
            ups: { div: 'abaCampoOpUps', btn: 'tabBtnOpUps' },
            planejamento: { div: 'abaCampoOpPlanejamento', btn: 'tabBtnOpPlanejamento' },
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
                resUps, resUpsCad, resFazendas, resPlan, resJor, resOcorr, resFrentes, resGruas,
                resAlocBase, resAlocDia, resEscalas, resComboio, resViagens, resSetores
            ] = await Promise.all([
                addFilial(client.from('campo_operacional_ups').select('*')).order('prioridade', { ascending: true }).order('id', { ascending: false }),
                addFilial(client.from('monitoramento_ups').select('id, codigo, fazenda_id, distancia_asfalto, distancia_terra, dmt_medio')).order('codigo', { ascending: true }),
                addFilial(client.from('monitoramento_fazendas').select('id, nome')).order('nome', { ascending: true }),
                addFilial(client.from('campo_operacional_planejamento').select('*')).order('frente', { ascending: true }).order('up', { ascending: true }),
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

            state.fazendasLista = resFazendas.data || [];
            state.fazendasMap = {};
            state.fazendasLista.forEach(f => { state.fazendasMap[String(f.id)] = f.nome; });

            state.upsCadastradas = (resUpsCad.data || []).map(u => ({
                ...u,
                fazenda_nome: state.fazendasMap[String(u.fazenda_id)] || ''
            }));

            state.ups = resUps.data || [];
            state.planejamento = resPlan.error ? [] : (resPlan.data || []);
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
            popularFiltrosPlanejamentoOperacional();
            atualizarKPIsOperacional();
            window.renderizarUpsOperacional();
            window.renderizarPlanejamentoOperacional();
            window.renderizarEquipesOperacional();
            renderizarJornadasOperacional();
            window.renderizarOcorrenciasOperacional();

            // Integração 1: Se veio do botão "Programar" no Cadastro de UP, abre o modal preenchido
            if (window.__sgcUpParaProgramar) {
                const dados = window.__sgcUpParaProgramar;
                window.__sgcUpParaProgramar = null;
                window.mudarAbaCampoOperacional('ups');
                window.abrirModalUpOperacional(null, dados);
            }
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

    function popularFiltrosPlanejamentoOperacional() {
        const preencher = (id, labelTodos, valores) => {
            const el = document.getElementById(id);
            if (!el) return;
            const atual = el.value;
            const unicos = [...new Set(valores.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
            el.innerHTML = `<option value="">${labelTodos}</option>` + unicos.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
            if (unicos.includes(atual)) el.value = atual;
        };

        preencher('opPlanFiltroFrente', 'Todas as Frentes', state.planejamento.map(r => r.frente));
        preencher('opPlanFiltroStatus', 'Todos os Status', state.planejamento.map(r => r.status));
        preencher('opPlanFiltroMaterial', 'Todos os Materiais', state.planejamento.map(r => r.material));
        preencher('opPlanFiltroModal', 'Todos os Modais', state.planejamento.map(r => r.modal));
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

    // ==================== ABA 2: PLANEJAMENTO (CLIENTE) ====================
    function getPlanejamentoFiltrado() {
        const busca = norm(document.getElementById('opPlanBusca')?.value);
        const fFrente = document.getElementById('opPlanFiltroFrente')?.value || '';
        const fStatus = document.getElementById('opPlanFiltroStatus')?.value || '';
        const fMat = document.getElementById('opPlanFiltroMaterial')?.value || '';
        const fModal = document.getElementById('opPlanFiltroModal')?.value || '';

        return state.planejamento.filter(r => {
            if (fFrente && r.frente !== fFrente) return false;
            if (fStatus && r.status !== fStatus) return false;
            if (fMat && r.material !== fMat) return false;
            if (fModal && r.modal !== fModal) return false;
            if (busca && !norm(`${r.up_produto} ${r.up} ${r.fazenda} ${r.material} ${r.status} ${r.tatico} ${r.status_mvia} ${r.frente}`).includes(busca)) return false;
            return true;
        });
    }

    window.renderizarPlanejamentoOperacional = function () {
        const tbody = document.getElementById('opTbodyPlanejamento');
        if (!tbody) return;

        const lista = getPlanejamentoFiltrado();
        const soma = (campo) => lista.reduce((s, r) => s + (Number(r[campo]) || 0), 0);

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('opPlanKpiTotal', lista.length.toLocaleString('pt-BR'));
        set('opPlanKpiVolume', fmtNumBR(soma('volume'), 2));
        set('opPlanKpiEstoque', fmtNumBR(soma('estoque_vol'), 2));
        set('opPlanKpiTatico', fmtNumBR(soma('tatico_vol'), 2));
        set('opPlanKpiRealizado', fmtNumBR(soma('realizado'), 2));

        if (!lista.length) {
            tbody.innerHTML = `<tr><td colspan="25" class="p-8 text-center text-slate-400">
                Nenhum registro de planejamento encontrado. Clique em <strong>Importar Planilha</strong> para carregar os dados do cliente.
            </td></tr>`;
            return;
        }

        tbody.innerHTML = lista.map(r => {
            const stNorm = norm(r.status);
            let stCls = 'bg-slate-800 text-slate-300 border-slate-700';
            if (stNorm.includes('finaliz')) stCls = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
            else if (stNorm.includes('andamento') || stNorm.includes('carreg') || stNorm.includes('ativ')) stCls = 'bg-sky-500/15 text-sky-300 border-sky-500/35';
            else if (stNorm.includes('bloq') || stNorm.includes('parada')) stCls = 'bg-rose-500/15 text-rose-300 border-rose-500/35';
            else if (stNorm.includes('prog') || stNorm.includes('pend')) stCls = 'bg-amber-500/15 text-amber-300 border-amber-500/35';

            return `<tr class="hover:bg-slate-800/40">
                <td class="px-3 py-2 font-mono text-slate-300">${esc(r.up_produto || '-')}</td>
                <td class="px-3 py-2 font-extrabold text-white">${esc(r.up || '-')}</td>
                <td class="px-3 py-2 text-slate-200">${esc(r.material || '-')}</td>
                <td class="px-3 py-2"><span class="px-2 py-0.5 rounded border text-[10px] font-bold ${stCls}">${esc(r.status || '-')}</span></td>
                <td class="px-3 py-2 text-slate-300">${esc(r.estoque || '-')}</td>
                <td class="px-3 py-2 text-white font-semibold">${esc(r.fazenda || '-')}</td>
                <td class="px-3 py-2 text-slate-300">${esc(r.modal || '-')}</td>
                <td class="px-3 py-2 text-slate-300">${esc(r.tatico || '-')}</td>
                <td class="px-3 py-2 text-slate-300">${esc(r.status_mvia || '-')}</td>
                <td class="px-3 py-2 text-right font-mono text-amber-300">${fmtNumBR(r.km_t, 1)}</td>
                <td class="px-3 py-2 text-right font-mono text-sky-300">${fmtNumBR(r.km_a, 1)}</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-orange-300">${fmtNumBR(r.km_tt, 1)}</td>
                <td class="px-3 py-2 text-right font-mono text-slate-200">${fmtNumBR(r.db, 2)}</td>
                <td class="px-3 py-2 text-center font-bold text-slate-200">${esc(r.cl || '-')}</td>
                <td class="px-3 py-2 text-right font-mono text-slate-300">${fmtNumBR(r.tpc_hj, 0)}</td>
                <td class="px-3 py-2 text-right font-mono text-slate-300">${fmtNumBR(r.tpc_tr, 0)}</td>
                <td class="px-3 py-2 text-center text-slate-300">${fmtDataBR(r.dt_ini)}</td>
                <td class="px-3 py-2 text-center text-slate-300">${fmtDataBR(r.dt_corte)}</td>
                <td class="px-3 py-2 text-center text-slate-300">${esc(r.origem || '-')}</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-sky-300">${fmtNumBR(r.volume, 2)}</td>
                <td class="px-3 py-2 text-right font-mono text-amber-300">${fmtNumBR(r.estoque_vol, 2)}</td>
                <td class="px-3 py-2 text-right font-mono text-indigo-300">${fmtNumBR(r.tatico_vol, 2)}</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-emerald-300">${fmtNumBR(r.realizado, 2)}</td>
                <td class="px-3 py-2 font-bold text-teal-300">${esc(r.frente || '-')}</td>
                <td class="px-3 py-2 text-right">
                    <div class="inline-flex items-center gap-1">
                        <button onclick="window.programarUpDoPlanejamento(${r.id})" class="p-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-[10px]" title="Programar esta UP"><i class="fas fa-calendar-plus"></i></button>
                        <button onclick="window.excluirLinhaPlanejamentoOperacional(${r.id})" class="p-1 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-[10px]" title="Excluir registro"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    };

    // Integração 4: Programar UP direto de uma linha do Planejamento (Cliente)
    window.programarUpDoPlanejamento = function (planId) {
        const r = state.planejamento.find(item => String(item.id) === String(planId));
        if (!r) return;

        const cod = String(r.up || r.up_produto || '').trim().toUpperCase();
        const upCad = state.upsCadastradas.find(u => String(u.codigo || '').trim().toUpperCase() === cod);
        const asf = Number(r.km_a || 0);
        const ter = Number(r.km_t || 0);
        const dmt = Number(r.km_tt || 0) > 0 ? Number(r.km_tt) : +(asf + ter).toFixed(2);

        window.abrirModalUpOperacional(null, {
            up_cadastro_id: upCad ? upCad.id : null,
            codigo_up: cod,
            fazenda: r.fazenda || (upCad ? upCad.fazenda_nome : ''),
            distancia_asfalto: asf,
            distancia_terra: ter,
            dmt_medio: dmt,
            volume_previsto_m3: Number(r.volume || 0),
            frente_nome: r.frente || ''
        });
    };

    // Integração 2: Sincronizar Planejamento (Cliente) -> Cadastro de UP e Fazendas
    window.sincronizarPlanejamentoComCadastroUP = async function () {
        const client = getClient();
        if (!client) return;

        const lista = getPlanejamentoFiltrado();
        if (!lista.length) {
            notificar('Nenhum registro no planejamento para sincronizar.', 'warning');
            return;
        }

        const codigosExistentes = new Set(state.upsCadastradas.map(u => String(u.codigo || '').trim().toUpperCase()));
        const novasPorCodigo = new Map();

        lista.forEach(r => {
            const cod = String(r.up || '').trim().toUpperCase();
            if (!cod || codigosExistentes.has(cod) || novasPorCodigo.has(cod)) return;
            const asf = Number(r.km_a || 0);
            const ter = Number(r.km_t || 0);
            const dmt = Number(r.km_tt || 0) > 0 ? Number(r.km_tt) : +(asf + ter).toFixed(2);
            novasPorCodigo.set(cod, {
                codigo: cod,
                fazenda: String(r.fazenda || '').trim() || 'FAZENDA NÃO INFORMADA',
                asfalto: asf,
                terra: ter,
                dmt: dmt
            });
        });

        if (novasPorCodigo.size === 0) {
            notificar('Todas as UPs do planejamento já estão cadastradas em Cadastro de UP e Fazendas.', 'info');
            return;
        }

        let confirmado = false;
        if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
                title: 'Sincronizar com Cadastro de UPs?',
                text: `Foram encontradas ${novasPorCodigo.size} UP(s) no planejamento que ainda não existem no Cadastro de UP e Fazendas. Deseja cadastrá-las agora com suas fazendas e distâncias (DMT)?`,
                icon: 'question',
                showCancelButton: true,
                confirmButtonText: 'Sim, sincronizar',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#0284c7',
                background: '#0f172a',
                color: '#f8fafc'
            });
            confirmado = res.isConfirmed;
        } else {
            confirmado = confirm(`Cadastrar ${novasPorCodigo.size} UP(s) nova(s) do planejamento no Cadastro de UP e Fazendas?`);
        }

        if (!confirmado) return;

        const btn = document.getElementById('btnSyncPlanCadUp');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sincronizando...';
        }

        try {
            let cadastradas = 0;
            for (const item of novasPorCodigo.values()) {
                const idCriado = await garantirUpNoCadastro(client, item.codigo, item.fazenda, item.asfalto, item.terra, item.dmt);
                if (idCriado) cadastradas++;
            }
            notificar(`${cadastradas} UP(s) sincronizada(s) com o Cadastro de UP e Fazendas!`, 'success');
            await window.carregarDadosCampoOperacional();
        } catch (err) {
            console.error('[Sync Plan -> Cadastro UP] Erro:', err);
            notificar('Erro ao sincronizar UPs: ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-sync"></i> Sincronizar Cadastro UPs';
            }
        }
    };

    // ==================== IMPORTADOR INTELIGENTE COM DETECÇÃO DE CONFLITOS ====================
    function limparTextoPlan(val) {
        if (val === null || val === undefined) return null;
        const s = String(val).trim();
        if (!s || s === '-' || s === '--') return null;
        return s;
    }

    function parseNumeroPlan(val) {
        if (val === null || val === undefined || val === '') return null;
        if (typeof val === 'number') return isNaN(val) ? null : Number(val.toFixed(2));
        let s = String(val).trim();
        if (!s || s === '-' || s === '--') return null;
        if (s.includes(',') && s.includes('.')) {
            s = s.replace(/\./g, '').replace(',', '.');
        } else if (s.includes(',')) {
            s = s.replace(',', '.');
        }
        const n = parseFloat(s);
        return isNaN(n) ? null : Number(n.toFixed(2));
    }

    function parseDataPlan(val) {
        if (val === null || val === undefined || val === '') return null;
        if (typeof val === 'number' && val > 20000 && val < 90000) {
            const utcDays = Math.floor(val - 25569);
            const d = new Date(utcDays * 86400 * 1000);
            if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
        }
        const s = String(val).trim();
        if (!s || s === '-' || s === '--') return null;
        const mBR = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
        if (mBR) {
            const dd = mBR[1].padStart(2, '0');
            const mm = mBR[2].padStart(2, '0');
            const yy = mBR[3].length === 2 ? `20${mBR[3]}` : mBR[3];
            return `${yy}-${mm}-${dd}`;
        }
        const mISO = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (mISO) {
            return `${mISO[1]}-${mISO[2].padStart(2, '0')}-${mISO[3].padStart(2, '0')}`;
        }
        return null;
    }

    function mapearLinhaPlanilha(row, nomeAba, arquivoNome) {
        const mapa = {};
        Object.keys(row).forEach(k => {
            mapa[norm(k).replace(/\s+/g, ' ')] = row[k];
        });

        const get = (...chaves) => {
            for (const c of chaves) {
                const k = norm(c).replace(/\s+/g, ' ');
                if (mapa[k] !== undefined) return mapa[k];
            }
            return null;
        };

        const upProduto = limparTextoPlan(get('UP-PRODUTO', 'UP PRODUTO', 'UP_PRODUTO'));
        const up = limparTextoPlan(get('UP', 'CODIGO UP'));

        if (!up && !upProduto) return null;

        return {
            filial_id: state.filialId,
            up_produto: upProduto,
            up: up,
            material: limparTextoPlan(get('Material')),
            status: limparTextoPlan(get('Status')),
            estoque: limparTextoPlan(get('Estoque')),
            fazenda: limparTextoPlan(get('Fazenda')),
            modal: limparTextoPlan(get('Modal')),
            tatico: limparTextoPlan(get('Tático', 'Tatico')),
            status_mvia: limparTextoPlan(get('Status Mvia', 'Status_Mvia')),
            km_t: parseNumeroPlan(get('Km T', 'Km_T')),
            km_a: parseNumeroPlan(get('Km A', 'Km_A')),
            km_tt: parseNumeroPlan(get('Km TT', 'Km_TT')),
            db: parseNumeroPlan(get('DB')),
            cl: limparTextoPlan(get('CL')),
            tpc_hj: parseNumeroPlan(get('TPC HJ', 'TPC_HJ')),
            tpc_tr: parseNumeroPlan(get('TPC TR', 'TPC_TR')),
            dt_ini: parseDataPlan(get('Dt Ini', 'Dt_Ini', 'Data Inicio')),
            dt_corte: parseDataPlan(get('Dt Corte', 'Dt_Corte', 'Data Corte')),
            origem: limparTextoPlan(get('Origem')),
            volume: parseNumeroPlan(get('Volume')),
            estoque_vol: parseNumeroPlan(get('Estoque (Vol)', 'Estoque Vol', 'Estoque_Vol')),
            tatico_vol: parseNumeroPlan(get('Tático (Vol)', 'Tatico (Vol)', 'Tatico Vol', 'Tatico_Vol')),
            realizado: parseNumeroPlan(get('Realizado')),
            frente: limparTextoPlan(get('Frente')) || nomeAba || null,
            arquivo_origem: arquivoNome || null,
            importado_por: getUsuarioNome(),
            updated_at: new Date().toISOString()
        };
    }

    function chaveConflitoPlan(r) {
        const idUp = norm(r.up_produto || `${r.up || ''}_${r.material || ''}`);
        const fr = norm(r.frente || '');
        return `${idUp}|${fr}`;
    }

    function descreverDiferencasPlan(antigo, novo) {
        const diffs = [];
        const dIniAnt = antigo.dt_ini ? String(antigo.dt_ini).slice(0, 10) : '';
        const dIniNov = novo.dt_ini ? String(novo.dt_ini).slice(0, 10) : '';
        if (dIniAnt !== dIniNov) {
            diffs.push(`<span class="text-rose-300 font-bold">Dt Ini: ${fmtDataBR(dIniAnt)} → ${fmtDataBR(dIniNov)}</span>`);
        }
        const dCorAnt = antigo.dt_corte ? String(antigo.dt_corte).slice(0, 10) : '';
        const dCorNov = novo.dt_corte ? String(novo.dt_corte).slice(0, 10) : '';
        if (dCorAnt !== dCorNov) {
            diffs.push(`Dt Corte: ${fmtDataBR(dCorAnt)} → ${fmtDataBR(dCorNov)}`);
        }
        if (norm(antigo.status) !== norm(novo.status)) {
            diffs.push(`Status: ${esc(antigo.status || '-')} → ${esc(novo.status || '-')}`);
        }
        if (Number(antigo.volume || 0) !== Number(novo.volume || 0)) {
            diffs.push(`Vol: ${fmtNumBR(antigo.volume)} → ${fmtNumBR(novo.volume)}`);
        }
        if (Number(antigo.realizado || 0) !== Number(novo.realizado || 0)) {
            diffs.push(`Real: ${fmtNumBR(antigo.realizado)} → ${fmtNumBR(novo.realizado)}`);
        }
        if (!diffs.length) {
            diffs.push('<span class="text-slate-400">Registro já existe no banco com os mesmos dados principais</span>');
        }
        return diffs.join(' • ');
    }

    window.abrirModalImportarPlanejamentoOperacional = function () {
        state.planejamentoNovos = [];
        state.planejamentoConflitos = [];
        state.planejamentoArquivoNome = '';
        const inp = document.getElementById('opPlanArquivoInput');
        if (inp) inp.value = '';
        document.getElementById('opPlanPreviewContainer')?.classList.add('hidden');
        document.getElementById('opPlanConflitosContainer')?.classList.add('hidden');
        const btn = document.getElementById('btnConfirmarImportPlanOp');
        if (btn) btn.disabled = true;

        const m = document.getElementById('modalCampoOpImportarPlan');
        m.classList.remove('hidden'); m.classList.add('flex');
    };

    window.fecharModalImportarPlanejamentoOperacional = function () {
        const m = document.getElementById('modalCampoOpImportarPlan');
        m.classList.add('hidden'); m.classList.remove('flex');
    };

    window.alterarAcaoConflitoPlan = function (idx, acao) {
        if (state.planejamentoConflitos[idx]) {
            state.planejamentoConflitos[idx].acao = acao;
        }
    };

    window.definirAcaoTodosConflitosPlan = function (acao) {
        state.planejamentoConflitos.forEach((c, idx) => {
            c.acao = acao;
            const sel = document.getElementById(`selConflitoPlan_${idx}`);
            if (sel) sel.value = acao;
        });
    };

    window.lerArquivoPlanejamentoOperacional = async function (event) {
        const file = event.target?.files?.[0];
        if (!file) return;

        try {
            const XLSX = await garantirXLSX();
            const buffer = await file.arrayBuffer();
            const wb = XLSX.read(buffer, { type: 'array' });

            const registros = [];
            wb.SheetNames.forEach(sheetName => {
                const ws = wb.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(ws, { defval: null });
                rows.forEach(r => {
                    const mapped = mapearLinhaPlanilha(r, sheetName, file.name);
                    if (mapped) registros.push(mapped);
                });
            });

            // Mapa dos registros já existentes no banco para detectar conflitos
            const bancoMap = new Map();
            state.planejamento.forEach(b => {
                const k = chaveConflitoPlan(b);
                if (!bancoMap.has(k)) bancoMap.set(k, b);
            });

            const novos = [];
            const conflitos = [];

            registros.forEach(reg => {
                const k = chaveConflitoPlan(reg);
                const existente = bancoMap.get(k);
                if (existente) {
                    conflitos.push({
                        existente,
                        novo: reg,
                        acao: 'SOBRESCREVER',
                        resumoDiff: descreverDiferencasPlan(existente, reg)
                    });
                } else {
                    novos.push(reg);
                }
            });

            state.planejamentoNovos = novos;
            state.planejamentoConflitos = conflitos;
            state.planejamentoArquivoNome = file.name;

            const prevBox = document.getElementById('opPlanPreviewContainer');
            const prevResumo = document.getElementById('opPlanPreviewResumo');
            const prevTbody = document.getElementById('opPlanPreviewTbody');
            const novosBox = document.getElementById('opPlanNovosBox');
            const confBox = document.getElementById('opPlanConflitosContainer');
            const confTitulo = document.getElementById('opPlanConflitosTitulo');
            const confTbody = document.getElementById('opPlanConflitosTbody');
            const btn = document.getElementById('btnConfirmarImportPlanOp');

            if (!registros.length) {
                notificar('Nenhuma linha válida com coluna UP ou UP-PRODUTO foi encontrada na planilha.', 'warning');
                prevBox?.classList.add('hidden');
                if (btn) btn.disabled = true;
                return;
            }

            const frentes = [...new Set(registros.map(r => r.frente).filter(Boolean))];
            if (prevResumo) {
                prevResumo.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-3">
                            <span><strong class="text-emerald-400">${novos.length}</strong> novos</span>
                            <span><strong class="${conflitos.length ? 'text-amber-400' : 'text-slate-400'}">${conflitos.length}</strong> conflitos</span>
                            <span class="text-slate-400">Total lido: <strong class="text-white">${registros.length}</strong></span>
                        </div>
                        <span class="text-slate-400">Frentes: <strong class="text-white">${esc(frentes.join(', ') || 'Não informada')}</strong></span>
                    </div>`;
            }

            // Renderiza conflitos se houver
            if (conflitos.length > 0) {
                if (confTitulo) confTitulo.textContent = `${conflitos.length} conflito(s) encontrado(s) com o banco — escolha o que fazer:`;
                if (confTbody) {
                    confTbody.innerHTML = conflitos.map((c, idx) => `
                        <tr>
                            <td class="px-2.5 py-2 whitespace-nowrap">
                                <div class="font-bold text-white">${esc(c.novo.up || c.novo.up_produto)}</div>
                                <div class="text-[10px] text-teal-300">${esc(c.novo.frente || '-')} • ${esc(c.novo.fazenda || '-')}</div>
                            </td>
                            <td class="px-2.5 py-2 text-slate-200 leading-relaxed">${c.resumoDiff}</td>
                            <td class="px-2.5 py-2">
                                <select id="selConflitoPlan_${idx}" onchange="window.alterarAcaoConflitoPlan(${idx}, this.value)" class="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10.5px] text-white font-semibold">
                                    <option value="SOBRESCREVER" selected>Sobrescrever no banco</option>
                                    <option value="IGNORAR">Ignorar (manter banco)</option>
                                    <option value="MANTER_AMBOS">Manter ambos (duplicar)</option>
                                    <option value="EXCLUIR_BANCO">Excluir antigo do banco</option>
                                </select>
                            </td>
                        </tr>`).join('');
                }
                confBox?.classList.remove('hidden');
            } else {
                confBox?.classList.add('hidden');
            }

            // Renderiza prévia dos novos
            if (novos.length > 0) {
                if (prevTbody) {
                    prevTbody.innerHTML = novos.slice(0, 8).map(r => `
                        <tr>
                            <td class="px-2.5 py-1.5 font-bold text-white">${esc(r.up || '-')}</td>
                            <td class="px-2.5 py-1.5 text-slate-300">${esc(r.material || '-')}</td>
                            <td class="px-2.5 py-1.5 text-emerald-300">${esc(r.status || '-')}</td>
                            <td class="px-2.5 py-1.5 text-slate-200">${esc(r.fazenda || '-')}</td>
                            <td class="px-2.5 py-1.5 text-teal-300">${esc(r.frente || '-')}</td>
                            <td class="px-2.5 py-1.5 text-right font-mono text-sky-300">${fmtNumBR(r.volume, 2)}</td>
                            <td class="px-2.5 py-1.5 text-right font-mono text-emerald-300">${fmtNumBR(r.realizado, 2)}</td>
                            <td class="px-2.5 py-1.5 text-center text-slate-300">${fmtDataBR(r.dt_ini)}</td>
                        </tr>`).join('');
                }
                novosBox?.classList.remove('hidden');
            } else {
                novosBox?.classList.add('hidden');
            }

            prevBox?.classList.remove('hidden');
            if (btn) btn.disabled = false;
        } catch (err) {
            console.error('[Planejamento Import] Erro ao ler arquivo:', err);
            notificar('Erro ao ler a planilha: ' + err.message, 'error');
        }
    };

    window.confirmarImportacaoPlanejamentoOperacional = async function () {
        const client = getClient();
        if (!client) return;

        const btn = document.getElementById('btnConfirmarImportPlanOp');
        const paraInserir = [...state.planejamentoNovos];
        const paraAtualizar = [];
        const paraExcluirIds = [];

        state.planejamentoConflitos.forEach(c => {
            if (c.acao === 'SOBRESCREVER') {
                paraAtualizar.push({ id: c.existente.id, payload: c.novo });
            } else if (c.acao === 'MANTER_AMBOS') {
                paraInserir.push(c.novo);
            } else if (c.acao === 'EXCLUIR_BANCO') {
                paraExcluirIds.push(c.existente.id);
            }
        });

        if (!paraInserir.length && !paraAtualizar.length && !paraExcluirIds.length) {
            notificar('Nenhuma alteração selecionada para gravar.', 'info');
            window.fecharModalImportarPlanejamentoOperacional();
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Gravando...';
        }

        try {
            // 1. Inserir novos em lotes de 200
            const tamanhoLote = 200;
            for (let i = 0; i < paraInserir.length; i += tamanhoLote) {
                const lote = paraInserir.slice(i, i + tamanhoLote);
                const { error } = await client.from('campo_operacional_planejamento').insert(lote);
                if (error) throw error;
            }

            // 2. Sobrescrever conflitos escolhidos
            for (const item of paraAtualizar) {
                const { error } = await client
                    .from('campo_operacional_planejamento')
                    .update(item.payload)
                    .eq('id', item.id);
                if (error) throw error;
            }

            // 3. Excluir antigos marcados para exclusão
            if (paraExcluirIds.length > 0) {
                const { error } = await client
                    .from('campo_operacional_planejamento')
                    .delete()
                    .in('id', paraExcluirIds);
                if (error) throw error;
            }

            window.fecharModalImportarPlanejamentoOperacional();
            notificar(
                `Importação concluída: ${paraInserir.length} inserido(s), ${paraAtualizar.length} atualizado(s), ${paraExcluirIds.length} excluído(s).`,
                'success'
            );
            window.mudarAbaCampoOperacional('planejamento');
            await window.carregarDadosCampoOperacional();
        } catch (err) {
            console.error('[Planejamento Import] Erro ao gravar:', err);
            notificar('Erro ao gravar planejamento no banco: ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-database mr-1"></i> Gravar no Banco de Dados';
            }
        }
    };

    window.excluirLinhaPlanejamentoOperacional = async function (id) {
        if (!confirm('Remover esta linha do planejamento?')) return;
        const { error } = await getClient().from('campo_operacional_planejamento').delete().eq('id', id);
        if (error) { notificar('Erro ao excluir: ' + error.message, 'error'); return; }
        await window.carregarDadosCampoOperacional();
    };

    window.limparPlanejamentoOperacional = async function () {
        const fFrente = document.getElementById('opPlanFiltroFrente')?.value || '';
        const msg = fFrente
            ? `Deseja excluir TODOS os registros de planejamento da frente "${fFrente}"?`
            : 'Deseja excluir TODOS os registros de planejamento desta filial?';
        if (!confirm(msg)) return;

        let q = getClient().from('campo_operacional_planejamento').delete().gt('id', 0);
        if (state.filialId !== null) q = q.eq('filial_id', state.filialId);
        if (fFrente) q = q.eq('frente', fFrente);

        const { error } = await q;
        if (error) { notificar('Erro ao limpar planejamento: ' + error.message, 'error'); return; }
        notificar('Planejamento limpo com sucesso.', 'success');
        await window.carregarDadosCampoOperacional();
    };

    window.exportarPlanejamentoOperacionalExcel = async function () {
        const lista = getPlanejamentoFiltrado();
        if (!lista.length) {
            notificar('Não há dados filtrados para exportar.', 'warning');
            return;
        }
        try {
            const XLSX = await garantirXLSX();
            const dados = lista.map(r => ({
                'UP-PRODUTO': r.up_produto || '',
                'UP': r.up || '',
                'Material': r.material || '',
                'Status': r.status || '',
                'Estoque': r.estoque || '',
                'Fazenda': r.fazenda || '',
                'Modal': r.modal || '',
                'Tático': r.tatico || '',
                'Status Mvia': r.status_mvia || '',
                'Km T': r.km_t,
                'Km A': r.km_a,
                'Km TT': r.km_tt,
                'DB': r.db,
                'CL': r.cl || '',
                'TPC HJ': r.tpc_hj,
                'TPC TR': r.tpc_tr,
                'Dt Ini': r.dt_ini ? fmtDataBR(r.dt_ini) : '',
                'Dt Corte': r.dt_corte ? fmtDataBR(r.dt_corte) : '',
                'Origem': r.origem || '',
                'Volume': r.volume,
                'Estoque (Vol)': r.estoque_vol,
                'Tático (Vol)': r.tatico_vol,
                'Realizado': r.realizado,
                'Frente': r.frente || ''
            }));
            const ws = XLSX.utils.json_to_sheet(dados);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Planejamento');
            XLSX.writeFile(wb, `Planejamento_Cliente_${getHojeISO()}.xlsx`);
        } catch (err) {
            notificar('Erro ao exportar Excel: ' + err.message, 'error');
        }
    };

    // ==================== ABA 3: EQUIPES, LÍDERES & GRUAS ====================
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

    // ==================== ABA 4: TEMPO DE CAMPO ====================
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

    // ==================== ABA 5: DIÁRIO DE CAMPO ====================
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
    window.abrirModalUpOperacional = function (id = null, prefill = null) {
        document.getElementById('formCampoOpUp')?.reset();
        document.getElementById('opUpId').value = '';
        document.getElementById('opUpCadastroId').value = '';
        document.getElementById('opUpSelectCadastro').value = '';
        const chkSalvarCad = document.getElementById('opUpSalvarNoCadastro');
        if (chkSalvarCad) chkSalvarCad.checked = true;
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
            if (prefill) {
                if (prefill.up_cadastro_id) {
                    document.getElementById('opUpCadastroId').value = prefill.up_cadastro_id;
                    document.getElementById('opUpSelectCadastro').value = prefill.up_cadastro_id;
                }
                if (prefill.codigo_up) document.getElementById('opUpCodigo').value = prefill.codigo_up;
                if (prefill.fazenda) document.getElementById('opUpFazenda').value = prefill.fazenda;
                document.getElementById('opUpAsfalto').value = Number(prefill.distancia_asfalto || 0).toFixed(2);
                document.getElementById('opUpTerra').value = Number(prefill.distancia_terra || 0).toFixed(2);
                document.getElementById('opUpDmt').value = Number(prefill.dmt_medio || 0).toFixed(2);
                if (badge && Number(prefill.dmt_medio || 0) > 0) {
                    badge.textContent = `DMT: ${Number(prefill.dmt_medio).toFixed(1)} km`;
                }
                if (prefill.volume_previsto_m3) {
                    document.getElementById('opUpVolume').value = prefill.volume_previsto_m3;
                }
                if (prefill.frente_nome) {
                    const frObj = state.frentesProprias.find(f => norm(f.frente) === norm(prefill.frente_nome) || norm(f.frente).includes(norm(prefill.frente_nome)));
                    if (frObj) document.getElementById('opUpFrente').value = frObj.id;
                }
            }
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
        let upCadId = document.getElementById('opUpCadastroId').value;
        const selFrente = document.getElementById('opUpFrente');
        const frenteId = selFrente.value ? Number(selFrente.value) : null;
        const frenteNome = selFrente.selectedIndex > 0 ? selFrente.options[selFrente.selectedIndex].getAttribute('data-nome') : null;
        const usuario = getUsuarioNome();
        const codigoUp = document.getElementById('opUpCodigo').value.trim().toUpperCase();
        const fazendaNome = document.getElementById('opUpFazenda').value.trim() || null;
        const asf = parseFloat(document.getElementById('opUpAsfalto').value) || 0;
        const ter = parseFloat(document.getElementById('opUpTerra').value) || 0;
        const dmt = +(asf + ter).toFixed(2);
        const deveSalvarNoCadastro = document.getElementById('opUpSalvarNoCadastro')?.checked;

        // Integração 3: Se a UP ainda não está no Cadastro de UP e Fazendas, cadastra automaticamente
        if (deveSalvarNoCadastro && !upCadId && codigoUp) {
            const idAuto = await garantirUpNoCadastro(client, codigoUp, fazendaNome, asf, ter, dmt);
            if (idAuto) upCadId = idAuto;
        }

        const payload = {
            filial_id: state.filialId,
            up_cadastro_id: upCadId ? Number(upCadId) : null,
            codigo_up: codigoUp,
            fazenda: fazendaNome,
            distancia_asfalto: asf,
            distancia_terra: ter,
            dmt_medio: dmt,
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