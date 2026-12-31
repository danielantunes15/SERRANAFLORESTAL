// ==================== modules/campo/cadastro_up/cadastro_up.js ====================
// MÓDULO DE GESTÃO DE UP E FAZENDAS COM DISTÂNCIAS LOGÍSTICAS (DMT) — PAGINADO E INTEGRADO AO OPERACIONAL

(function () {
    let cacheFazendas = [];
    let cacheUPs = [];
    let cacheStatusOperacionalMap = {};
    let cacheUPsPendentes = new Map();
    let paginaAtual = 1;
    let itensPorPagina = 20;

    function getClientUP() {
        if (window.supabaseClient) return window.supabaseClient;
        if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
        if (typeof db !== 'undefined' && db.supabase) return db.supabase;
        return null;
    }

    function obterFilialUsuarioLogadoUP() {
        return (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
            ? parseInt(window.currentUser.filial_id, 10) : null;
    }

    function escUP(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function notificarUP(msg, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else if (typeof Swal !== 'undefined') Swal.fire({ toast: true, position: 'top-end', icon: tipo, title: msg, showConfirmButton: false, timer: 2500, background: '#0f172a', color: '#f8fafc' });
        else alert(msg);
    }

    document.addEventListener('click', function (event) {
        const trigger = document.getElementById('dropdownTrigger');
        const menu = document.getElementById('dropdownMenu');
        if (trigger && menu && !trigger.contains(event.target) && !menu.contains(event.target)) {
            menu.classList.add('hidden');
        }
    });

    window.toggleDropdownUP = function () {
        const menu = document.getElementById('dropdownMenu');
        if (menu) menu.classList.toggle('hidden');
    };

    window.alternarModoCadastroUP = function (modo) {
        const isManual = modo === 'manual';
        document.getElementById('boxModoUpViagens')?.classList.toggle('hidden', isManual);
        document.getElementById('boxModoUpManual')?.classList.toggle('hidden', !isManual);

        const btnV = document.getElementById('btnModoUpViagens');
        const btnM = document.getElementById('btnModoUpManual');
        if (btnV) btnV.className = !isManual ? 'px-2.5 py-1 rounded bg-emerald-600 text-white font-bold transition' : 'px-2.5 py-1 rounded text-slate-400 hover:text-white font-semibold transition';
        if (btnM) btnM.className = isManual ? 'px-2.5 py-1 rounded bg-emerald-600 text-white font-bold transition' : 'px-2.5 py-1 rounded text-slate-400 hover:text-white font-semibold transition';
    };

    window.recalcularDmtManualUP = function () {
        const asf = parseFloat(document.getElementById('upAsfaltoManual')?.value) || 0;
        const ter = parseFloat(document.getElementById('upTerraManual')?.value) || 0;
        const inp = document.getElementById('upDmtManual');
        if (inp) inp.value = (asf + ter).toFixed(2);
    };

    window.initCadastroUP = async function () {
        try {
            paginaAtual = 1;
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error('[Cadastro UP] Erro na inicialização:', e);
        }
    };

    window.carregarDadosCadastroUP = async function () {
        const client = getClientUP();
        const tbody = document.getElementById('tbodyCadastroUp');
        const ico = document.getElementById('icoSyncCadUp');

        if (!client) {
            if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-rose-400">Cliente Supabase não inicializado.</td></tr>';
            return;
        }

        if (ico) ico.classList.add('fa-spin');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando fazendas, UPs e status operacional...</td></tr>';
        }

        try {
            const filialLogada = obterFilialUsuarioLogadoUP();

            const inputInicio = document.getElementById('filtroDataInicialUp');
            const inputFim = document.getElementById('filtroDataFinalUp');
            if (inputInicio && inputFim && !inputInicio.value) {
                const hoje = new Date();
                const passado = new Date(hoje);
                passado.setDate(passado.getDate() - 30);
                inputInicio.value = passado.toISOString().split('T')[0];
                inputFim.value = hoje.toISOString().split('T')[0];
            }

            let qFaz = client.from('monitoramento_fazendas').select('id, nome, filial_id').order('nome', { ascending: true });
            let qUps = client.from('monitoramento_ups').select('id, codigo, fazenda_id, distancia_asfalto, distancia_terra, dmt_medio, filial_id').order('id', { ascending: false });
            let qOpUps = client.from('campo_operacional_ups').select('id, up_cadastro_id, codigo_up, status, frente_nome').order('id', { ascending: false });

            if (filialLogada !== null) {
                qFaz = qFaz.or(`filial_id.eq.${filialLogada},filial_id.is.null`);
                qUps = qUps.or(`filial_id.eq.${filialLogada},filial_id.is.null`);
                qOpUps = qOpUps.eq('filial_id', filialLogada);
            }

            const [resFaz, resUps, resOpUps] = await Promise.all([qFaz, qUps, qOpUps]);
            if (resFaz.error) throw resFaz.error;
            if (resUps.error) throw resUps.error;

            cacheFazendas = resFaz.data || [];
            cacheUPs = resUps.data || [];

            // Mapeia o status operacional mais relevante para cada UP
            cacheStatusOperacionalMap = {};
            const pesoStatus = { EM_CARREGAMENTO: 4, MOBILIZACAO: 3, PROGRAMADA: 2, CONCLUIDA: 1 };
            (resOpUps.data || []).forEach(op => {
                const cod = String(op.codigo_up || '').trim().toUpperCase();
                if (!cod) return;
                const atual = cacheStatusOperacionalMap[cod];
                if (!atual || (pesoStatus[op.status] || 0) > (pesoStatus[atual.status] || 0)) {
                    cacheStatusOperacionalMap[cod] = op;
                }
            });

            window.atualizarSelectFazendas();
            atualizarKPIsCadastroUP();
            window.renderizarTabelaCadastroUP();
        } catch (error) {
            console.error('[Cadastro UP] Erro ao carregar:', error);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-rose-400"><i class="fas fa-exclamation-triangle mr-2"></i>Falha ao sincronizar com o banco: ${escUP(error.message)}</td></tr>`;
            }
        } finally {
            if (ico) ico.classList.remove('fa-spin');
        }
    };

    function atualizarKPIsCadastroUP() {
        const totalFaz = cacheFazendas.length;
        const totalUps = cacheUPs.length;
        const upsComDmt = cacheUPs.filter(u => Number(u.dmt_medio) > 0);
        const dmtMedio = upsComDmt.length
            ? upsComDmt.reduce((s, u) => s + Number(u.dmt_medio || 0), 0) / upsComDmt.length
            : 0;

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('cadUpKpiFazendas', totalFaz);
        set('cadUpKpiTotalUps', totalUps);
        set('cadUpKpiDmtMedio', `${dmtMedio.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);
    }

    // Integração 1: Enviar UP direto do Cadastro para o modal Programar UP no Operacional
    window.enviarUpParaOperacional = function (upId) {
        const up = cacheUPs.find(u => String(u.id) === String(upId));
        if (!up) return;

        const fazObj = cacheFazendas.find(f => String(f.id) === String(up.fazenda_id));
        window.__sgcUpParaProgramar = {
            up_cadastro_id: up.id,
            codigo_up: up.codigo || '',
            fazenda: fazObj ? fazObj.nome : '',
            distancia_asfalto: Number(up.distancia_asfalto || 0),
            distancia_terra: Number(up.distancia_terra || 0),
            dmt_medio: Number(up.dmt_medio || 0)
        };

        if (typeof window.navegarPara === 'function') {
            window.navegarPara('campo_operacional');
        } else {
            notificarUP('Navegação indisponível. Abra o menu Operacional manualmente.', 'warning');
        }
    };

    window.carregarUPsPendentes = async function () {
        const client = getClientUP();
        const listaDiv = document.getElementById('listaUpsCheckbox');
        const btn = document.getElementById('btnBuscarUpsViagens');
        const kpiPend = document.getElementById('cadUpKpiPendentes');
        if (!client) return;

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Buscando...';
        }
        if (listaDiv) {
            listaDiv.innerHTML = '<div class="text-slate-400 text-xs italic p-2"><i class="fas fa-spinner fa-spin mr-1"></i> Buscando UPs no período...</div>';
        }

        try {
            const strInicio = document.getElementById('filtroDataInicialUp')?.value || '';
            const strFim = document.getElementById('filtroDataFinalUp')?.value || '';
            const filialLogada = obterFilialUsuarioLogadoUP();

            let query = client
                .from('historico_viagens')
                .select('up, distanciaAsfalto, distanciaTerra, created_at')
                .not('up', 'is', null)
                .order('id', { ascending: false })
                .limit(4000);

            if (filialLogada !== null) query = query.eq('filial_id', filialLogada);
            if (strInicio) query = query.gte('created_at', `${strInicio}T00:00:00`);
            if (strFim) query = query.lte('created_at', `${strFim}T23:59:59`);

            const { data, error } = await query;
            if (error) throw error;

            cacheUPsPendentes.clear();

            (data || []).forEach(v => {
                const upName = String(v.up || '').trim().toUpperCase();
                if (!upName || upName === '-' || upName === 'NULL' || upName === 'OUTRAS' || upName === 'OUTROS') return;

                const asf = parseFloat(v.distanciaAsfalto) || 0;
                const ter = parseFloat(v.distanciaTerra) || 0;

                if (!cacheUPsPendentes.has(upName)) {
                    cacheUPsPendentes.set(upName, { asfalto: asf, terra: ter });
                } else {
                    const cur = cacheUPsPendentes.get(upName);
                    if (cur.asfalto === 0 && asf > 0) cur.asfalto = asf;
                    if (cur.terra === 0 && ter > 0) cur.terra = ter;
                }
            });

            cacheUPs.forEach(upDb => {
                const cod = String(upDb.codigo || '').trim().toUpperCase();
                cacheUPsPendentes.delete(cod);
            });

            const upsOrdenadas = Array.from(cacheUPsPendentes.keys()).sort();
            if (kpiPend) kpiPend.textContent = upsOrdenadas.length;

            if (listaDiv) {
                if (upsOrdenadas.length === 0) {
                    listaDiv.innerHTML = '<div class="text-slate-400 text-xs italic p-2">Nenhuma UP pendente encontrada no período.</div>';
                } else {
                    listaDiv.innerHTML = upsOrdenadas.map(upName => `
                        <label class="flex items-center gap-2.5 px-2.5 py-1.5 rounded hover:bg-slate-800 cursor-pointer text-xs text-slate-200">
                            <input type="checkbox" class="up-checkbox accent-emerald-500 w-3.5 h-3.5" value="${escUP(upName)}" onchange="window.preencherDistanciasUP()">
                            <span class="font-semibold">${escUP(upName)}</span>
                        </label>
                    `).join('');
                }
            }

            const dropdownLabel = document.getElementById('dropdownLabel');
            if (dropdownLabel) {
                dropdownLabel.textContent = upsOrdenadas.length > 0
                    ? `${upsOrdenadas.length} UP(s) disponível(is) — clique para marcar`
                    : 'Nenhuma UP pendente no período';
            }
            notificarUP(`${upsOrdenadas.length} UP(s) pendente(s) encontrada(s).`, 'info');
        } catch (e) {
            console.error('[Cadastro UP] Erro ao buscar pendentes:', e);
            if (listaDiv) listaDiv.innerHTML = `<div class="text-rose-400 text-xs p-2">Erro ao buscar UPs: ${escUP(e.message)}</div>`;
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-search"></i> Buscar UPs das Viagens';
            }
        }
    };

    window.preencherDistanciasUP = function () {
        const inputAsfalto = document.getElementById('upDistAsfalto');
        const inputTerra = document.getElementById('upDistTerra');
        const inputDmt = document.getElementById('upDmtMedio');
        const dropdownLabel = document.getElementById('dropdownLabel');
        if (!inputAsfalto || !inputTerra) return;

        const upsSelecionadas = Array.from(document.querySelectorAll('.up-checkbox:checked')).map(cb => cb.value);

        if (dropdownLabel) {
            if (upsSelecionadas.length === 0) dropdownLabel.textContent = 'Selecione as UPs...';
            else if (upsSelecionadas.length === 1) dropdownLabel.textContent = upsSelecionadas[0];
            else dropdownLabel.textContent = `${upsSelecionadas.length} UPs selecionadas`;
        }

        if (upsSelecionadas.length === 1) {
            const dados = cacheUPsPendentes.get(upsSelecionadas[0]) || { asfalto: 0, terra: 0 };
            inputAsfalto.value = dados.asfalto.toFixed(2);
            inputTerra.value = dados.terra.toFixed(2);
            if (inputDmt) inputDmt.value = (dados.asfalto + dados.terra).toFixed(2);
        } else if (upsSelecionadas.length > 1) {
            const sAsf = [], sTer = [], sDmt = [];
            upsSelecionadas.forEach(upName => {
                const dados = cacheUPsPendentes.get(upName) || { asfalto: 0, terra: 0 };
                sAsf.push(`${upName}: ${dados.asfalto.toFixed(2)}`);
                sTer.push(`${upName}: ${dados.terra.toFixed(2)}`);
                sDmt.push(`${upName}: ${(dados.asfalto + dados.terra).toFixed(2)}`);
            });
            inputAsfalto.value = sAsf.join('\n');
            inputTerra.value = sTer.join('\n');
            if (inputDmt) inputDmt.value = sDmt.join('\n');
        } else {
            inputAsfalto.value = '0.00';
            inputTerra.value = '0.00';
            if (inputDmt) inputDmt.value = '0.00';
        }
    };

    window.atualizarSelectFazendas = function () {
        const opts = '<option value="">Selecione uma fazenda...</option>' +
            cacheFazendas.map(f => `<option value="${f.id}">${escUP(f.nome || 'Sem Nome')}</option>`).join('');

        ['selectUpFazenda', 'selectUpFazendaManual'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = opts;
        });

        const filtroFaz = document.getElementById('filtroFazendaTabelaUp');
        if (filtroFaz) {
            const atual = filtroFaz.value;
            filtroFaz.innerHTML = '<option value="">Todas as Fazendas</option>' +
                cacheFazendas.map(f => `<option value="${f.id}">${escUP(f.nome || 'Sem Nome')}</option>`).join('');
            filtroFaz.value = atual;
        }
    };

    window.salvarFazenda = async function () {
        const client = getClientUP();
        const inputNome = document.getElementById('upFazendaNome');
        if (!client || !inputNome) return;

        const nome = inputNome.value.trim();
        if (!nome) { notificarUP('Digite o nome da fazenda.', 'warning'); return; }

        try {
            const filialLogada = obterFilialUsuarioLogadoUP();
            const payload = { nome };
            if (filialLogada !== null) payload.filial_id = filialLogada;

            const { error } = await client.from('monitoramento_fazendas').insert([payload]);
            if (error) {
                if (error.code === '23505') notificarUP('Fazenda já cadastrada.', 'warning');
                else throw error;
                return;
            }

            inputNome.value = '';
            notificarUP('Fazenda adicionada com sucesso!', 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao salvar fazenda: ' + e.message, 'error');
        }
    };

    window.salvarUP = async function () {
        const client = getClientUP();
        const fazendaId = document.getElementById('selectUpFazenda')?.value;
        const upsSelecionadas = Array.from(document.querySelectorAll('.up-checkbox:checked')).map(cb => cb.value.trim().toUpperCase());

        if (!fazendaId) { notificarUP('Selecione a fazenda correspondente.', 'warning'); return; }
        if (upsSelecionadas.length === 0) { notificarUP('Marque pelo menos uma UP na lista.', 'warning'); return; }

        try {
            const filialLogada = obterFilialUsuarioLogadoUP();
            const payloads = upsSelecionadas.map(codigo => {
                const dados = cacheUPsPendentes.get(codigo) || { asfalto: 0, terra: 0 };
                const payload = {
                    codigo,
                    fazenda_id: parseInt(fazendaId, 10),
                    distancia_asfalto: dados.asfalto,
                    distancia_terra: dados.terra,
                    dmt_medio: +(dados.asfalto + dados.terra).toFixed(2)
                };
                if (filialLogada !== null) payload.filial_id = filialLogada;
                return payload;
            });

            const { error } = await client.from('monitoramento_ups').insert(payloads);
            if (error) {
                if (error.code === '23505') notificarUP('Uma ou mais UPs já estão cadastradas.', 'warning');
                else throw error;
                return;
            }

            document.getElementById('selectUpFazenda').value = '';
            document.getElementById('upDistAsfalto').value = '0.00';
            document.getElementById('upDistTerra').value = '0.00';
            document.getElementById('upDmtMedio').value = '0.00';
            document.getElementById('dropdownMenu')?.classList.add('hidden');

            paginaAtual = 1;
            notificarUP(`${payloads.length} UP(s) vinculada(s) com sucesso!`, 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao vincular UP(s): ' + e.message, 'error');
        }
    };

    window.salvarUPManual = async function () {
        const client = getClientUP();
        const fazendaId = document.getElementById('selectUpFazendaManual')?.value;
        const codigo = (document.getElementById('upCodigoManual')?.value || '').trim().toUpperCase();
        const asf = parseFloat(document.getElementById('upAsfaltoManual')?.value) || 0;
        const ter = parseFloat(document.getElementById('upTerraManual')?.value) || 0;

        if (!fazendaId) { notificarUP('Selecione a fazenda.', 'warning'); return; }
        if (!codigo) { notificarUP('Informe o código da UP.', 'warning'); return; }

        try {
            const filialLogada = obterFilialUsuarioLogadoUP();
            const payload = {
                codigo,
                fazenda_id: parseInt(fazendaId, 10),
                distancia_asfalto: asf,
                distancia_terra: ter,
                dmt_medio: +(asf + ter).toFixed(2)
            };
            if (filialLogada !== null) payload.filial_id = filialLogada;

            const { error } = await client.from('monitoramento_ups').insert([payload]);
            if (error) {
                if (error.code === '23505') notificarUP('Esta UP já está cadastrada.', 'warning');
                else throw error;
                return;
            }

            document.getElementById('upCodigoManual').value = '';
            document.getElementById('upAsfaltoManual').value = '0';
            document.getElementById('upTerraManual').value = '0';
            document.getElementById('upDmtManual').value = '0';

            paginaAtual = 1;
            notificarUP(`UP ${codigo} cadastrada com sucesso!`, 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao cadastrar UP: ' + e.message, 'error');
        }
    };

    window.filtrarTabelaUPs = function () {
        paginaAtual = 1;
        window.renderizarTabelaCadastroUP();
    };

    window.alterarItensPorPaginaUP = function () {
        const sel = document.getElementById('itensPorPaginaUp');
        itensPorPagina = parseInt(sel?.value || '20', 10) || 20;
        paginaAtual = 1;
        window.renderizarTabelaCadastroUP();
    };

    window.mudarPaginaUP = function (delta) {
        paginaAtual += delta;
        window.renderizarTabelaCadastroUP();
    };

    function renderBadgeStatusOp(codigoUp) {
        const cod = String(codigoUp || '').trim().toUpperCase();
        const op = cacheStatusOperacionalMap[cod];
        if (!op) {
            return '<span class="px-2 py-0.5 rounded bg-slate-800/80 text-slate-500 border border-slate-700/60 text-[10px] font-semibold">Não Programada</span>';
        }
        const cfg = {
            EM_CARREGAMENTO: { cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', txt: 'EM CARREGAMENTO' },
            PROGRAMADA: { cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40', txt: 'PROGRAMADA' },
            MOBILIZACAO: { cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40', txt: 'MOBILIZAÇÃO' },
            CONCLUIDA: { cls: 'bg-slate-700/70 text-slate-300 border-slate-600', txt: 'CONCLUÍDA' }
        }[op.status] || { cls: 'bg-slate-800 text-slate-300 border-slate-700', txt: op.status };

        const frenteTag = op.frente_nome ? ` • ${escUP(op.frente_nome)}` : '';
        return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${cfg.cls}" title="Status no Painel Operacional">${cfg.txt}${frenteTag}</span>`;
    }

    window.renderizarTabelaCadastroUP = function () {
        const tbody = document.getElementById('tbodyCadastroUp');
        const lblCont = document.getElementById('cadUpContadorLista');
        const infoPag = document.getElementById('cadUpInfoPaginacao');
        const numPag = document.getElementById('cadUpNumPagina');
        const btnAnt = document.getElementById('btnPagUpAnt');
        const btnProx = document.getElementById('btnPagUpProx');
        if (!tbody) return;

        try {
            const termoBusca = (document.getElementById('buscaTabelaUp')?.value || '').toLowerCase().trim();
            const fazendaFiltro = document.getElementById('filtroFazendaTabelaUp')?.value || '';

            const fazendasMap = {};
            cacheFazendas.forEach(f => {
                fazendasMap[String(f.id)] = f;
            });

            const totalPorFazenda = {};
            cacheUPs.forEach(u => {
                const k = String(u.fazenda_id || '');
                if (k) totalPorFazenda[k] = (totalPorFazenda[k] || 0) + 1;
            });

            const upsFiltradas = cacheUPs.filter(up => {
                const fObj = fazendasMap[String(up.fazenda_id || '')];
                const nomeFaz = String(fObj?.nome || 'Sem Fazenda Vinculada');
                const codUp = String(up.codigo || '');

                if (fazendaFiltro && String(up.fazenda_id || '') !== String(fazendaFiltro)) return false;
                if (termoBusca) {
                    if (!codUp.toLowerCase().includes(termoBusca) && !nomeFaz.toLowerCase().includes(termoBusca)) {
                        return false;
                    }
                }
                return true;
            });

            const totalItens = upsFiltradas.length;
            const totalPaginas = Math.max(1, Math.ceil(totalItens / itensPorPagina));
            if (paginaAtual < 1) paginaAtual = 1;
            if (paginaAtual > totalPaginas) paginaAtual = totalPaginas;

            const inicio = (paginaAtual - 1) * itensPorPagina;
            const fim = Math.min(inicio + itensPorPagina, totalItens);
            const slicePagina = upsFiltradas.slice(inicio, fim);

            if (lblCont) lblCont.textContent = `(${totalItens} UP(s) encontrada(s))`;
            if (infoPag) infoPag.textContent = totalItens > 0 ? `Mostrando ${inicio + 1} a ${fim} de ${totalItens} UPs` : 'Nenhum registro encontrado';
            if (numPag) numPag.textContent = `${paginaAtual} / ${totalPaginas}`;
            if (btnAnt) btnAnt.disabled = paginaAtual <= 1;
            if (btnProx) btnProx.disabled = paginaAtual >= totalPaginas;

            if (slicePagina.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400">Nenhuma UP encontrada para os filtros selecionados.</td></tr>';
                return;
            }

            const grupos = new Map();
            slicePagina.forEach(up => {
                const fId = String(up.fazenda_id || 'SEM_FAZENDA');
                if (!grupos.has(fId)) {
                    const fObj = fazendasMap[fId];
                    grupos.set(fId, {
                        fazendaId: fObj ? fObj.id : null,
                        fazendaNome: fObj ? String(fObj.nome || 'Sem Nome') : 'Sem Fazenda Vinculada',
                        totalReal: totalPorFazenda[fId] || 0,
                        ups: []
                    });
                }
                grupos.get(fId).ups.push(up);
            });

            let html = '';
            grupos.forEach(grp => {
                html += `
                    <tr class="bg-slate-800/75 border-t border-slate-700/80">
                        <td colspan="5" class="px-4 py-2.5 font-extrabold text-white text-xs">
                            <div class="flex items-center gap-2 flex-wrap">
                                <i class="fas fa-tractor text-sky-400"></i>
                                <span>${escUP(grp.fazendaNome)}</span>
                                <span class="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] text-emerald-300 font-bold">${grp.ups.length} nesta pág.${grp.totalReal > grp.ups.length ? ` • ${grp.totalReal} no total` : ''}</span>
                            </div>
                        </td>
                        <td class="px-4 py-2.5 text-right whitespace-nowrap">
                            ${grp.fazendaId ? `
                                <div class="inline-flex items-center justify-end gap-1.5">
                                    <button onclick="window.desvincularTodasUPsFazenda(${grp.fazendaId}, '${escUP(grp.fazendaNome)}')" class="px-2.5 py-1 rounded bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/30 text-amber-300 text-[11px] font-bold transition" title="Desvincular todas as UPs desta fazenda (mantém a fazenda)">
                                        <i class="fas fa-unlink mr-1"></i> Desvincular Todas
                                    </button>
                                    <button onclick="window.excluirFazenda(${grp.fazendaId}, '${escUP(grp.fazendaNome)}')" class="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-[11px] font-bold transition" title="Excluir Fazenda inteira">
                                        <i class="fas fa-trash-alt mr-1"></i> Excluir
                                    </button>
                                </div>` : ''}
                        </td>
                    </tr>
                `;

                grp.ups.forEach(up => {
                    html += `
                        <tr class="hover:bg-slate-800/35 transition">
                            <td class="pl-10 pr-4 py-2 font-bold text-sky-300">↳ ${escUP(up.codigo || '-')}</td>
                            <td class="px-4 py-2 text-center">${renderBadgeStatusOp(up.codigo)}</td>
                            <td class="px-4 py-2 text-center text-slate-300">${parseFloat(up.distancia_asfalto || 0).toFixed(2)} km</td>
                            <td class="px-4 py-2 text-center text-slate-300">${parseFloat(up.distancia_terra || 0).toFixed(2)} km</td>
                            <td class="px-4 py-2 text-center font-extrabold text-orange-300">${parseFloat(up.dmt_medio || 0).toFixed(2)} km</td>
                            <td class="px-4 py-2 text-right whitespace-nowrap">
                                <div class="inline-flex items-center justify-end gap-1.5">
                                    <button onclick="window.enviarUpParaOperacional(${up.id})" class="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold transition" title="Programar esta UP no Operacional">
                                        <i class="fas fa-calendar-plus mr-1"></i> Programar
                                    </button>
                                    <button onclick="window.excluirUP(${up.id}, '${escUP(up.codigo)}')" class="px-2 py-1 rounded bg-slate-800 hover:bg-rose-600/30 text-rose-300 text-[11px] font-semibold transition" title="Desvincular UP">
                                        <i class="fas fa-times"></i>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                });
            });

            tbody.innerHTML = html;
        } catch (err) {
            console.error('[Cadastro UP] Erro ao renderizar tabela:', err);
            tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-rose-400">Erro ao renderizar tabela: ${escUP(err.message)}</td></tr>`;
        }
    };

    window.desvincularTodasUPsFazenda = async function (fazendaId, nomeFazenda) {
        const qtd = cacheUPs.filter(u => String(u.fazenda_id) === String(fazendaId)).length;
        if (qtd === 0) {
            notificarUP('Esta fazenda não possui UPs vinculadas.', 'info');
            return;
        }

        let confirmado = false;
        if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
                title: 'Desvincular todas as UPs?',
                text: `Serão desvinculadas todas as ${qtd} UP(s) da fazenda "${nomeFazenda}". A fazenda continuará cadastrada.`,
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Sim, desvincular todas',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#d97706',
                background: '#0f172a',
                color: '#f8fafc'
            });
            confirmado = res.isConfirmed;
        } else {
            confirmado = confirm(`Deseja desvincular todas as ${qtd} UP(s) da fazenda "${nomeFazenda}"? A fazenda continuará cadastrada.`);
        }

        if (!confirmado) return;

        const client = getClientUP();
        try {
            const { error } = await client.from('monitoramento_ups').delete().eq('fazenda_id', fazendaId);
            if (error) throw error;
            notificarUP(`${qtd} UP(s) desvinculada(s) da fazenda "${nomeFazenda}".`, 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao desvincular UPs: ' + e.message, 'error');
        }
    };

    window.excluirFazenda = async function (id, nome) {
        if (!confirm(`Deseja realmente EXCLUIR a fazenda "${nome}" e desvincular todas as suas UPs?`)) return;
        const client = getClientUP();
        try {
            await client.from('monitoramento_ups').delete().eq('fazenda_id', id);
            const { error } = await client.from('monitoramento_fazendas').delete().eq('id', id);
            if (error) throw error;
            notificarUP('Fazenda removida.', 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao excluir fazenda: ' + e.message, 'error');
        }
    };

    window.excluirUP = async function (id, codigo) {
        if (!confirm(`Deseja desvincular a UP "${codigo}" desta fazenda?`)) return;
        const client = getClientUP();
        try {
            const { error } = await client.from('monitoramento_ups').delete().eq('id', id);
            if (error) throw error;
            notificarUP(`UP ${codigo} desvinculada.`, 'success');
            await window.carregarDadosCadastroUP();
        } catch (e) {
            console.error(e);
            notificarUP('Erro ao desvincular UP: ' + e.message, 'error');
        }
    };
})();