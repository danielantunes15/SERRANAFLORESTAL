// ==================== modules/campo/controle_baterias/controle_baterias.js ====================

(function() {
    const HORAS_CARGA_MAXIMA = 72;
    const MS_CARGA_MAXIMA = HORAS_CARGA_MAXIMA * 60 * 60 * 1000;

    let bateriasCache = [];
    let movimentacoesCache = [];
    let programacoesCache = [];
    let timerAtualizacaoCarga = null;

    function getClient() {
        return window.supabaseClient || (window.db && window.db.supabase) || window.supabase;
    }

    function getFilialAtual() {
        if (typeof window.getFilialAtiva === 'function') {
            const f = window.getFilialAtiva();
            return f ? String(f) : null;
        }
        if (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id) {
            return String(currentUser.filial_id);
        }
        return null;
    }

    function getUsuarioLogadoNome() {
        if (typeof currentUser !== 'undefined' && currentUser) {
            return currentUser.nome || currentUser.username || 'Usuário';
        }
        return 'Usuário';
    }

    function notificar(msg, tipo = 'success') {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(msg, tipo);
        } else if (typeof Swal !== 'undefined') {
            Swal.fire({
                toast: true,
                position: 'top-end',
                icon: tipo === 'error' ? 'error' : (tipo === 'warning' ? 'warning' : 'success'),
                title: msg,
                showConfirmButton: false,
                timer: 3000
            });
        } else {
            alert(msg);
        }
    }

    function formatarDataHora(iso) {
        if (!iso) return '-';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleString('pt-BR', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    }

    function toDatetimeLocalValue(dateObj = new Date()) {
        const pad = n => String(n).padStart(2, '0');
        return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
    }

    function calcularProgressoCarga(inicioIso) {
        if (!inicioIso) {
            return { percentual: 0, horasDecorridas: 0, horasRestantes: HORAS_CARGA_MAXIMA, concluida: false, textoRestante: '72h 00m' };
        }
        const inicio = new Date(inicioIso).getTime();
        const agora = Date.now();
        const decorridoMs = Math.max(0, agora - inicio);
        const restanteMs = Math.max(0, MS_CARGA_MAXIMA - decorridoMs);

        const percentual = Math.min(100, Math.round((decorridoMs / MS_CARGA_MAXIMA) * 100));
        const horasDec = Math.floor(decorridoMs / 3600000);
        const minsDec = Math.floor((decorridoMs % 3600000) / 60000);
        const horasRest = Math.floor(restanteMs / 3600000);
        const minsRest = Math.floor((restanteMs % 3600000) / 60000);

        return {
            percentual,
            horasDecorridas: horasDec,
            textoDecorrido: `${horasDec}h ${String(minsDec).padStart(2, '0')}m`,
            textoRestante: restanteMs === 0 ? 'Carga 100% Concluída' : `${horasRest}h ${String(minsRest).padStart(2, '0')}m restantes`,
            concluida: restanteMs === 0
        };
    }

    // ==================== INICIALIZAÇÃO ====================
    window.initCampoControleBaterias = async function() {
        if (timerAtualizacaoCarga) clearInterval(timerAtualizacaoCarga);

        await carregarGruasDatalist();
        await window.carregarDadosBaterias(false);

        timerAtualizacaoCarga = setInterval(() => {
            if (window.__paginaAtualSGC !== 'campo_controle_baterias') {
                clearInterval(timerAtualizacaoCarga);
                return;
            }
            renderizarSalaCarga();
            atualizarKPIs();
        }, 60000);
    };

    async function carregarGruasDatalist() {
        const dl = document.getElementById('datalistGruasBateria');
        if (!dl) return;
        const gruasSet = new Set();

        try {
            const client = getClient();
            if (client) {
                const { data } = await client.from('gruas').select('nome, prefixo, placa');
                (data || []).forEach(g => {
                    const label = g.prefixo || g.nome || g.placa;
                    if (label) gruasSet.add(String(label).toUpperCase());
                });
            }
        } catch (e) { /* tabela opcional */ }

        bateriasCache.forEach(b => {
            if (b.grua_atual) gruasSet.add(String(b.grua_atual).toUpperCase());
        });

        dl.innerHTML = [...gruasSet].sort().map(g => `<option value="${g}"></option>`).join('');
    }

    window.carregarDadosBaterias = async function(feedback = false) {
        const client = getClient();
        if (!client) {
            notificar('Conexão com Supabase não encontrada.', 'error');
            return;
        }

        const filialId = getFilialAtual();

        try {
            let qBat = client.from('campo_baterias').select('*').order('codigo', { ascending: true });
            let qMov = client.from('campo_baterias_movimentacoes').select('*').order('data_movimentacao', { ascending: false }).limit(200);
            let qProg = client.from('campo_baterias_programacao').select('*').order('data_programada', { ascending: true });

            if (filialId) {
                qBat = qBat.eq('filial_id', filialId);
                qMov = qMov.eq('filial_id', filialId);
                qProg = qProg.eq('filial_id', filialId);
            }

            const [resBat, resMov, resProg] = await Promise.all([qBat, qMov, qProg]);

            if (resBat.error) throw resBat.error;
            if (resMov.error) throw resMov.error;
            if (resProg.error) throw resProg.error;

            bateriasCache = resBat.data || [];
            movimentacoesCache = resMov.data || [];
            programacoesCache = resProg.data || [];

            atualizarKPIs();
            renderizarSalaCarga();
            window.renderizarTabelaInventario();
            window.renderizarTabelaProgramacao();
            window.renderizarTabelaHistorico();

            if (feedback) notificar('Dados de baterias atualizados.', 'info');
        } catch (err) {
            console.error('[Controle de Baterias] Erro ao carregar:', err);
            notificar('Erro ao carregar dados: ' + (err.message || err), 'error');
        }
    };

    // ==================== ABAS ====================
    window.alternarAbaBaterias = function(aba) {
        document.querySelectorAll('.bat-tab-pane').forEach(el => el.classList.add('hidden'));
        document.querySelectorAll('.bat-tab-btn').forEach(btn => {
            btn.classList.remove('bg-emerald-600', 'text-white');
            btn.classList.add('bg-slate-800', 'text-slate-300');
        });

        const mapa = {
            carga: { pane: 'abaBatCarga', btn: 'tabBtnCarga' },
            inventario: { pane: 'abaBatInventario', btn: 'tabBtnInventario' },
            programacao: { pane: 'abaBatProgramacao', btn: 'tabBtnProgramacao' },
            historico: { pane: 'abaBatHistorico', btn: 'tabBtnHistorico' }
        };

        const alvo = mapa[aba] || mapa.carga;
        const paneEl = document.getElementById(alvo.pane);
        const btnEl = document.getElementById(alvo.btn);
        if (paneEl) paneEl.classList.remove('hidden');
        if (btnEl) {
            btnEl.classList.remove('bg-slate-800', 'text-slate-300');
            btnEl.classList.add('bg-emerald-600', 'text-white');
        }
    };

    // ==================== KPIs ====================
    function atualizarKPIs() {
        const ativas = bateriasCache.filter(b => b.status !== 'DESCARTADA');
        const estoque = bateriasCache.filter(b => b.status === 'ESTOQUE');
        const carregando = bateriasCache.filter(b => b.status === 'CARREGANDO');
        const instaladas = bateriasCache.filter(b => b.status === 'INSTALADA');
        const pendentes = programacoesCache.filter(p => p.status === 'PENDENTE');

        const prontas72h = carregando.filter(b => calcularProgressoCarga(b.inicio_carga_em).concluida).length;

        const setTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };

        setTxt('kpiBatTotal', ativas.length);
        setTxt('kpiBatEstoque', estoque.length);
        setTxt('kpiBatCarregando', carregando.length);
        setTxt('kpiBatProntasRetirar', `${prontas72h} atingiram 72h`);
        setTxt('kpiBatInstaladas', instaladas.length);
        setTxt('kpiBatProgramadas', pendentes.length);
    }

    // ==================== ABA 1: SALA DE CARGA (72H) ====================
    function renderizarSalaCarga() {
        const grid = document.getElementById('gridBateriasCarregando');
        const lblAtt = document.getElementById('batUltimaAtualizacaoCarga');
        if (!grid) return;

        if (lblAtt) {
            lblAtt.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
        }

        const lista = bateriasCache
            .filter(b => b.status === 'CARREGANDO')
            .sort((a, b) => new Date(a.inicio_carga_em || 0) - new Date(b.inicio_carga_em || 0));

        if (lista.length === 0) {
            grid.innerHTML = `
                <div class="col-span-full bg-slate-900/70 border border-slate-700/70 rounded-xl p-10 text-center text-slate-400">
                    <i class="fas fa-bolt text-4xl text-slate-600 mb-3"></i>
                    <p class="font-semibold text-slate-300">Nenhuma bateria em processo de carga no momento.</p>
                    <p class="text-xs mt-1">Clique em "Enviar p/ Carga (72h)" para iniciar o monitoramento.</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = lista.map(b => {
            const prog = calcularProgressoCarga(b.inicio_carga_em);
            const borda = prog.concluida ? 'border-emerald-500/70 bg-emerald-950/20' : 'border-amber-500/40 bg-slate-900/80';
            const corBarra = prog.concluida ? 'bg-emerald-500' : 'bg-amber-500';
            const badge = prog.concluida
                ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"><i class="fas fa-check-circle mr-1"></i>100% PRONTA</span>`
                : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40"><i class="fas fa-bolt mr-1"></i>CARREGANDO (${prog.percentual}%)</span>`;

            return `
                <div class="rounded-xl border ${borda} p-5 shadow-lg flex flex-col justify-between gap-4">
                    <div class="space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-lg font-extrabold text-white">${b.codigo}</div>
                                <div class="text-xs text-slate-400">${b.marca || '-'} ${b.modelo || ''} • ${b.amperagem || '-'} (${b.voltagem || '12V'})</div>
                            </div>
                            ${badge}
                        </div>

                        <div>
                            <div class="flex justify-between text-xs font-semibold mb-1">
                                <span class="text-slate-300">Decorrido: ${prog.textoDecorrido} / 72h</span>
                                <span class="${prog.concluida ? 'text-emerald-400' : 'text-amber-300'}">${prog.textoRestante}</span>
                            </div>
                            <div class="w-full h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
                                <div class="${corBarra} h-full transition-all duration-500" style="width: ${prog.percentual}%"></div>
                            </div>
                        </div>

                        <div class="grid grid-cols-2 gap-2 text-xs bg-slate-950/60 rounded-lg p-3 border border-slate-800">
                            <div>
                                <span class="text-slate-500 block">Enviado por</span>
                                <strong class="text-slate-200">${b.enviado_carga_por || 'Não informado'}</strong>
                            </div>
                            <div>
                                <span class="text-slate-500 block">Local da Carga</span>
                                <strong class="text-slate-200">${b.local_carga || 'Oficina'}</strong>
                            </div>
                            <div>
                                <span class="text-slate-500 block">Início da Carga</span>
                                <strong class="text-slate-300">${formatarDataHora(b.inicio_carga_em)}</strong>
                            </div>
                            <div>
                                <span class="text-slate-500 block">Previsão 100% (72h)</span>
                                <strong class="${prog.concluida ? 'text-emerald-400' : 'text-amber-300'}">${formatarDataHora(b.previsao_fim_carga_em)}</strong>
                            </div>
                        </div>
                    </div>

                    <button onclick="concluirCargaBateria('${b.id}')" class="w-full py-2.5 rounded-lg ${prog.concluida ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-slate-800 hover:bg-slate-700 border border-slate-600'} text-white text-sm font-bold transition flex items-center justify-center gap-2">
                        <i class="fas fa-check"></i> ${prog.concluida ? 'Liberar para Estoque (100%)' : 'Encerrar Carga Antecipadamente'}
                    </button>
                </div>
            `;
        }).join('');
    }

    // ==================== ABA 2: INVENTÁRIO ====================
    window.renderizarTabelaInventario = function() {
        const tbody = document.getElementById('tbodyBatInventario');
        if (!tbody) return;

        const busca = (document.getElementById('filtroBatBusca')?.value || '').trim().toLowerCase();
        const statusFiltro = document.getElementById('filtroBatStatus')?.value || '';

        const filtradas = bateriasCache.filter(b => {
            if (statusFiltro && b.status !== statusFiltro) return false;
            if (!busca) return true;
            const txt = `${b.codigo} ${b.marca || ''} ${b.modelo || ''} ${b.grua_atual || ''} ${b.enviado_carga_por || ''} ${b.observacoes || ''}`.toLowerCase();
            return txt.includes(busca);
        });

        if (filtradas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400">Nenhuma bateria encontrada.</td></tr>`;
            return;
        }

        const badgeStatus = (b) => {
            if (b.status === 'ESTOQUE') return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300">ESTOQUE</span>`;
            if (b.status === 'INSTALADA') return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/20 text-blue-300">INSTALADA</span>`;
            if (b.status === 'CARREGANDO') {
                const p = calcularProgressoCarga(b.inicio_carga_em);
                return `<span class="px-2.5 py-1 rounded-full text-xs font-bold ${p.concluida ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">CARGA ${p.percentual}%</span>`;
            }
            if (b.status === 'MANUTENCAO') return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-orange-500/20 text-orange-300">MANUTENÇÃO</span>`;
            return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300">DESCARTADA</span>`;
        };

        tbody.innerHTML = filtradas.map(b => `
            <tr class="hover:bg-slate-800/50 transition">
                <td class="p-3.5 font-extrabold text-white">${b.codigo}</td>
                <td class="p-3.5">${b.marca || '-'} <span class="text-slate-400 text-xs block">${b.modelo || ''}</span></td>
                <td class="p-3.5 text-xs">${b.amperagem || '-'} / ${b.voltagem || '12V'}</td>
                <td class="p-3.5">${badgeStatus(b)}</td>
                <td class="p-3.5 text-xs">
                    ${b.status === 'INSTALADA' ? `<strong class="text-blue-300">${b.grua_atual || '-'}</strong><span class="block text-slate-400">${b.posicao_grua || ''}</span>` : (b.status === 'CARREGANDO' ? `<span class="text-amber-300">${b.local_carga || 'Sala de Carga'}</span>` : 'Almoxarifado / Estoque')}
                </td>
                <td class="p-3.5 text-xs text-slate-300">
                    ${b.enviado_carga_por ? `Env: <strong>${b.enviado_carga_por}</strong>` : (b.observacoes || '-')}
                </td>
                <td class="p-3.5 text-right whitespace-nowrap space-x-1">
                    ${b.status !== 'CARREGANDO' && b.status !== 'DESCARTADA' ? `<button onclick="abrirModalEnviarCarga('${b.id}')" class="px-2.5 py-1.5 rounded bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white text-xs font-semibold transition" title="Enviar para Carga 72h"><i class="fas fa-bolt"></i></button>` : ''}
                    <button onclick="abrirModalNovaBateria('${b.id}')" class="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-blue-600 text-slate-200 text-xs font-semibold transition" title="Editar"><i class="fas fa-edit"></i></button>
                    <button onclick="excluirBateria('${b.id}', '${b.codigo}')" class="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-rose-600 text-slate-200 text-xs font-semibold transition" title="Excluir"><i class="fas fa-trash"></i></button>
                </td>
            </tr>
        `).join('');
    };

    // ==================== ABA 3: PROGRAMAÇÃO DE TROCAS ====================
    window.renderizarTabelaProgramacao = function() {
        const tbody = document.getElementById('tbodyBatProgramacao');
        if (!tbody) return;

        const filtroStatus = document.getElementById('filtroProgStatus')?.value || '';
        const lista = programacoesCache.filter(p => !filtroStatus || p.status === filtroStatus);

        if (lista.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400">Nenhuma troca programada encontrada.</td></tr>`;
            return;
        }

        tbody.innerHTML = lista.map(p => {
            const atrasada = p.status === 'PENDENTE' && new Date(p.data_programada) < new Date();
            const corPrio = p.prioridade === 'ALTA' ? 'text-rose-400 font-bold' : (p.prioridade === 'BAIXA' ? 'text-slate-400' : 'text-amber-300 font-semibold');
            const badgeSt = p.status === 'PENDENTE'
                ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold ${atrasada ? 'bg-rose-500/20 text-rose-300' : 'bg-purple-500/20 text-purple-300'}">${atrasada ? 'ATRASADA' : 'PENDENTE'}</span>`
                : (p.status === 'CONCLUIDA'
                    ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300">CONCLUÍDA</span>`
                    : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-700 text-slate-300">CANCELADA</span>`);

            return `
                <tr class="hover:bg-slate-800/50 transition">
                    <td class="p-3.5 font-semibold ${atrasada ? 'text-rose-400' : 'text-white'}">${formatarDataHora(p.data_programada)}</td>
                    <td class="p-3.5 font-extrabold text-blue-300">${p.grua}</td>
                    <td class="p-3.5">${p.bateria_prevista_codigo || '<span class="text-slate-500">A definir</span>'}</td>
                    <td class="p-3.5">${p.responsavel || '-'}</td>
                    <td class="p-3.5 text-xs ${corPrio}">${p.prioridade || 'NORMAL'}</td>
                    <td class="p-3.5">${badgeSt}</td>
                    <td class="p-3.5 text-right whitespace-nowrap space-x-1">
                        ${p.status === 'PENDENTE' ? `
                            <button onclick="executarTrocaProgramada('${p.id}')" class="px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition" title="Executar Troca Agora">
                                <i class="fas fa-play mr-1"></i>Executar
                            </button>
                            <button onclick="cancelarProgramacaoTroca('${p.id}')" class="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-rose-600 text-slate-200 text-xs font-semibold transition" title="Cancelar">
                                <i class="fas fa-times"></i>
                            </button>
                        ` : '-'}
                    </td>
                </tr>
            `;
        }).join('');
    };

    // ==================== ABA 4: HISTÓRICO ====================
    window.renderizarTabelaHistorico = function() {
        const tbody = document.getElementById('tbodyBatHistorico');
        if (!tbody) return;

        const busca = (document.getElementById('filtroHistBatBusca')?.value || '').trim().toLowerCase();
        const lista = movimentacoesCache.filter(m => {
            if (!busca) return true;
            const txt = `${m.tipo} ${m.grua || ''} ${m.bateria_retirada_codigo || ''} ${m.bateria_instalada_codigo || ''} ${m.enviado_por || ''} ${m.responsavel_troca || ''} ${m.motivo || ''}`.toLowerCase();
            return txt.includes(busca);
        });

        if (lista.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhuma movimentação registrada.</td></tr>`;
            return;
        }

        tbody.innerHTML = lista.map(m => `
            <tr class="hover:bg-slate-800/50 transition text-xs">
                <td class="p-3.5 whitespace-nowrap text-slate-300">${formatarDataHora(m.data_movimentacao)}</td>
                <td class="p-3.5 font-bold text-emerald-400">${m.tipo}</td>
                <td class="p-3.5 font-bold text-blue-300">${m.grua || '-'}</td>
                <td class="p-3.5 text-amber-300">${m.bateria_retirada_codigo || '-'}</td>
                <td class="p-3.5 text-emerald-300">${m.bateria_instalada_codigo || '-'}</td>
                <td class="p-3.5 font-semibold text-white">${m.enviado_por || '-'}</td>
                <td class="p-3.5 text-slate-300">${m.responsavel_troca || '-'}</td>
                <td class="p-3.5 text-slate-400">${m.horimetro_grua ? `Hor: ${m.horimetro_grua} • ` : ''}${m.motivo || ''} ${m.observacoes || ''}</td>
            </tr>
        `).join('');
    };

    // ==================== MODAIS AUXILIARES ====================
    function abrirModalBat(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('hidden');
            el.classList.add('flex');
        }
    }

    window.fecharModalBat = function(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    };

    // ==================== CRUD BATERIA ====================
    window.abrirModalNovaBateria = function(id = null) {
        const titulo = document.getElementById('tituloModalBatCadastro');
        const bat = id ? bateriasCache.find(b => b.id === id) : null;

        document.getElementById('batCadId').value = bat ? bat.id : '';
        document.getElementById('batCadCodigo').value = bat ? bat.codigo : '';
        document.getElementById('batCadStatus').value = bat ? bat.status : 'ESTOQUE';
        document.getElementById('batCadMarca').value = bat ? (bat.marca || '') : '';
        document.getElementById('batCadModelo').value = bat ? (bat.modelo || '') : '';
        document.getElementById('batCadAmperagem').value = bat ? (bat.amperagem || '') : '';
        document.getElementById('batCadVoltagem').value = bat ? (bat.voltagem || '12V') : '12V';
        document.getElementById('batCadGrua').value = bat ? (bat.grua_atual || '') : '';
        document.getElementById('batCadPosicao').value = bat ? (bat.posicao_grua || '') : '';
        document.getElementById('batCadObs').value = bat ? (bat.observacoes || '') : '';

        if (titulo) {
            titulo.innerHTML = bat
                ? `<i class="fas fa-edit text-blue-400 mr-2"></i>Editar Bateria (${bat.codigo})`
                : `<i class="fas fa-car-battery text-emerald-400 mr-2"></i>Nova Bateria`;
        }

        abrirModalBat('modalBatCadastro');
    };

    window.salvarCadastroBateria = async function() {
        const client = getClient();
        const id = document.getElementById('batCadId').value;
        const codigo = document.getElementById('batCadCodigo').value.trim().toUpperCase();

        if (!codigo) {
            notificar('Informe o código da bateria.', 'warning');
            return;
        }

        const status = document.getElementById('batCadStatus').value;
        const agora = new Date();
        const payload = {
            filial_id: getFilialAtual(),
            codigo,
            status,
            marca: document.getElementById('batCadMarca').value.trim(),
            modelo: document.getElementById('batCadModelo').value.trim(),
            amperagem: document.getElementById('batCadAmperagem').value.trim(),
            voltagem: document.getElementById('batCadVoltagem').value,
            grua_atual: document.getElementById('batCadGrua').value.trim().toUpperCase() || null,
            posicao_grua: document.getElementById('batCadPosicao').value.trim() || null,
            observacoes: document.getElementById('batCadObs').value.trim() || null,
            updated_at: agora.toISOString()
        };

        if (status === 'CARREGANDO' && !id) {
            payload.inicio_carga_em = agora.toISOString();
            payload.previsao_fim_carga_em = new Date(agora.getTime() + MS_CARGA_MAXIMA).toISOString();
            payload.enviado_carga_por = getUsuarioLogadoNome();
            payload.local_carga = 'Sala de Baterias / Oficina';
        }

        try {
            const res = id
                ? await client.from('campo_baterias').update(payload).eq('id', id)
                : await client.from('campo_baterias').insert([payload]);

            if (res.error) throw res.error;

            window.fecharModalBat('modalBatCadastro');
            notificar(id ? 'Bateria atualizada com sucesso!' : 'Bateria cadastrada com sucesso!');
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao salvar bateria: ' + err.message, 'error');
        }
    };

    window.excluirBateria = async function(id, codigo) {
        if (!confirm(`Deseja realmente excluir a bateria ${codigo}?`)) return;
        const client = getClient();
        try {
            const { error } = await client.from('campo_baterias').delete().eq('id', id);
            if (error) throw error;
            notificar(`Bateria ${codigo} excluída.`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao excluir: ' + err.message, 'error');
        }
    };

    // ==================== CARGA 72 HORAS ====================
    window.abrirModalEnviarCarga = function(batIdPreSelecionada = null) {
        const sel = document.getElementById('cargaBatSelect');
        const elegiveis = bateriasCache.filter(b => b.status !== 'CARREGANDO' && b.status !== 'DESCARTADA');

        sel.innerHTML = `<option value="">Selecione a bateria...</option>` +
            elegiveis.map(b => `<option value="${b.id}">${b.codigo} — ${b.marca || ''} (${b.status}${b.grua_atual ? ' / ' + b.grua_atual : ''})</option>`).join('');

        if (batIdPreSelecionada) sel.value = batIdPreSelecionada;

        document.getElementById('cargaEnviadoPor').value = getUsuarioLogadoNome();
        document.getElementById('cargaLocal').value = 'Sala de Baterias / Oficina';
        document.getElementById('cargaInicioDt').value = toDatetimeLocalValue(new Date());

        abrirModalBat('modalBatCarga');
    };

    window.salvarEnvioCarga = async function() {
        const client = getClient();
        const batId = document.getElementById('cargaBatSelect').value;
        const enviadoPor = document.getElementById('cargaEnviadoPor').value.trim();
        const localCarga = document.getElementById('cargaLocal').value.trim() || 'Sala de Baterias';
        const inicioVal = document.getElementById('cargaInicioDt').value;

        if (!batId || !enviadoPor || !inicioVal) {
            notificar('Preencha a bateria, quem enviou e a data/hora de início.', 'warning');
            return;
        }

        const bat = bateriasCache.find(b => b.id === batId);
        const inicioDate = new Date(inicioVal);
        const fimDate = new Date(inicioDate.getTime() + MS_CARGA_MAXIMA);

        try {
            const { error: errUpd } = await client.from('campo_baterias').update({
                status: 'CARREGANDO',
                grua_atual: null,
                inicio_carga_em: inicioDate.toISOString(),
                previsao_fim_carga_em: fimDate.toISOString(),
                enviado_carga_por: enviadoPor,
                local_carga: localCarga,
                updated_at: new Date().toISOString()
            }).eq('id', batId);

            if (errUpd) throw errUpd;

            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'ENVIO_CARGA',
                grua: bat?.grua_atual || null,
                bateria_retirada_id: batId,
                bateria_retirada_codigo: bat?.codigo || null,
                enviado_por: enviadoPor,
                responsavel_troca: getUsuarioLogadoNome(),
                observacoes: `Início carga 72h em ${localCarga}. Previsão 100%: ${formatarDataHora(fimDate.toISOString())}`
            }]);

            window.fecharModalBat('modalBatCarga');
            notificar(`Bateria ${bat?.codigo || ''} enviada para carga (72h)!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao iniciar carga: ' + err.message, 'error');
        }
    };

    window.concluirCargaBateria = async function(batId) {
        const bat = bateriasCache.find(b => b.id === batId);
        if (!bat) return;

        const prog = calcularProgressoCarga(bat.inicio_carga_em);
        const msg = prog.concluida
            ? `Confirmar liberação da bateria ${bat.codigo} (100% carregada) para o ESTOQUE?`
            : `A bateria ${bat.codigo} está com ${prog.percentual}% (${prog.textoDecorrido} de 72h). Deseja encerrar a carga antecipadamente e liberar para o ESTOQUE?`;

        if (!confirm(msg)) return;

        const client = getClient();
        try {
            const { error } = await client.from('campo_baterias').update({
                status: 'ESTOQUE',
                inicio_carga_em: null,
                previsao_fim_carga_em: null,
                updated_at: new Date().toISOString()
            }).eq('id', batId);

            if (error) throw error;

            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'CONCLUSAO_CARGA',
                bateria_instalada_id: batId,
                bateria_instalada_codigo: bat.codigo,
                enviado_por: bat.enviado_carga_por || null,
                responsavel_troca: getUsuarioLogadoNome(),
                observacoes: `Carga finalizada com ${prog.percentual}% (${prog.textoDecorrido}). Liberada p/ estoque.`
            }]);

            notificar(`Bateria ${bat.codigo} liberada para o estoque!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao concluir carga: ' + err.message, 'error');
        }
    };

    // ==================== TROCA DE BATERIA NA GRUA ====================
    window.abrirModalTrocaBateria = function(progObj = null) {
        const selRet = document.getElementById('trocaBatRetirada');
        const selInst = document.getElementById('trocaBatInstalada');

        const instaladas = bateriasCache.filter(b => b.status === 'INSTALADA' || b.status === 'MANUTENCAO');
        const disponiveis = bateriasCache.filter(b => b.status === 'ESTOQUE');

        selRet.innerHTML = `<option value="">Nenhuma / Não cadastrada</option>` +
            instaladas.map(b => `<option value="${b.id}">${b.codigo} (${b.grua_atual || 'Sem grua'})</option>`).join('');

        selInst.innerHTML = `<option value="">Selecione a bateria pronta do estoque...</option>` +
            disponiveis.map(b => `<option value="${b.id}">${b.codigo} — ${b.marca || ''} ${b.amperagem || ''}</option>`).join('');

        document.getElementById('trocaProgramacaoId').value = progObj ? progObj.id : '';
        document.getElementById('trocaGrua').value = progObj ? (progObj.grua || '') : '';
        document.getElementById('trocaHorimetro').value = '';
        document.getElementById('trocaEnviadoPor').value = getUsuarioLogadoNome();
        document.getElementById('trocaResponsavel').value = progObj ? (progObj.responsavel || getUsuarioLogadoNome()) : getUsuarioLogadoNome();
        document.getElementById('trocaObs').value = progObj ? (progObj.observacoes || '') : '';

        if (progObj && progObj.bateria_prevista_id) {
            selInst.value = progObj.bateria_prevista_id;
        }

        abrirModalBat('modalBatTroca');
    };

    window.executarTrocaProgramada = function(progId) {
        const prog = programacoesCache.find(p => p.id === progId);
        if (prog) window.abrirModalTrocaBateria(prog);
    };

    window.salvarTrocaBateria = async function() {
        const client = getClient();
        const grua = document.getElementById('trocaGrua').value.trim().toUpperCase();
        const batRetId = document.getElementById('trocaBatRetirada').value || null;
        const batInstId = document.getElementById('trocaBatInstalada').value || null;
        const enviarCarga = document.getElementById('trocaEnviarCargaAuto').checked;
        const enviadoPor = document.getElementById('trocaEnviadoPor').value.trim();
        const localCarga = document.getElementById('trocaLocalCarga').value.trim() || 'Sala de Baterias';
        const responsavel = document.getElementById('trocaResponsavel').value.trim();
        const horimetro = document.getElementById('trocaHorimetro').value;
        const motivo = document.getElementById('trocaMotivo').value;
        const obs = document.getElementById('trocaObs').value.trim();
        const progId = document.getElementById('trocaProgramacaoId').value || null;

        if (!grua || !batInstId || !responsavel) {
            notificar('Informe a Grua, a Bateria Instalada e o Responsável pela troca.', 'warning');
            return;
        }

        const batRet = batRetId ? bateriasCache.find(b => b.id === batRetId) : null;
        const batInst = bateriasCache.find(b => b.id === batInstId);
        const agora = new Date();

        try {
            // 1. Atualiza bateria instalada
            const { error: errInst } = await client.from('campo_baterias').update({
                status: 'INSTALADA',
                grua_atual: grua,
                updated_at: agora.toISOString()
            }).eq('id', batInstId);
            if (errInst) throw errInst;

            // 2. Atualiza bateria retirada (vai p/ carga 72h ou estoque)
            if (batRetId) {
                const updRet = enviarCarga
                    ? {
                        status: 'CARREGANDO',
                        grua_atual: null,
                        inicio_carga_em: agora.toISOString(),
                        previsao_fim_carga_em: new Date(agora.getTime() + MS_CARGA_MAXIMA).toISOString(),
                        enviado_carga_por: enviadoPor || responsavel,
                        local_carga: localCarga,
                        updated_at: agora.toISOString()
                    }
                    : {
                        status: 'MANUTENCAO',
                        grua_atual: null,
                        updated_at: agora.toISOString()
                    };

                const { error: errRet } = await client.from('campo_baterias').update(updRet).eq('id', batRetId);
                if (errRet) throw errRet;
            }

            // 3. Registra movimentação
            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'TROCA_GRUA',
                grua,
                bateria_retirada_id: batRetId,
                bateria_retirada_codigo: batRet ? batRet.codigo : null,
                bateria_instalada_id: batInstId,
                bateria_instalada_codigo: batInst ? batInst.codigo : null,
                enviado_por: enviadoPor || responsavel,
                responsavel_troca: responsavel,
                horimetro_grua: horimetro ? parseFloat(horimetro) : null,
                motivo,
                observacoes: obs || null
            }]);

            // 4. Se veio de uma programação, marca como concluída
            if (progId) {
                await client.from('campo_baterias_programacao').update({ status: 'CONCLUIDA' }).eq('id', progId);
            }

            window.fecharModalBat('modalBatTroca');
            notificar(`Troca registrada na ${grua}!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao registrar troca: ' + err.message, 'error');
        }
    };

    // ==================== PROGRAMAÇÃO DE TROCA ====================
    window.abrirModalProgramarTroca = function() {
        const sel = document.getElementById('progBatPrevista');
        const candidatas = bateriasCache.filter(b => b.status === 'ESTOQUE' || b.status === 'CARREGANDO');

        sel.innerHTML = `<option value="">A definir no momento da troca</option>` +
            candidatas.map(b => `<option value="${b.id}">${b.codigo} (${b.status === 'ESTOQUE' ? 'Pronta' : 'Em Carga'})</option>`).join('');

        document.getElementById('progGrua').value = '';
        document.getElementById('progDataHora').value = toDatetimeLocalValue(new Date());
        document.getElementById('progResponsavel').value = getUsuarioLogadoNome();
        document.getElementById('progPrioridade').value = 'NORMAL';
        document.getElementById('progObs').value = '';

        abrirModalBat('modalBatProgramar');
    };

    window.salvarProgramacaoTroca = async function() {
        const client = getClient();
        const grua = document.getElementById('progGrua').value.trim().toUpperCase();
        const dataHora = document.getElementById('progDataHora').value;
        const batId = document.getElementById('progBatPrevista').value || null;
        const responsavel = document.getElementById('progResponsavel').value.trim();
        const prioridade = document.getElementById('progPrioridade').value;
        const obs = document.getElementById('progObs').value.trim();

        if (!grua || !dataHora) {
            notificar('Informe a Grua e a Data/Hora programada.', 'warning');
            return;
        }

        const bat = batId ? bateriasCache.find(b => b.id === batId) : null;

        try {
            const { error } = await client.from('campo_baterias_programacao').insert([{
                filial_id: getFilialAtual(),
                grua,
                data_programada: new Date(dataHora).toISOString(),
                bateria_prevista_id: batId,
                bateria_prevista_codigo: bat ? bat.codigo : null,
                responsavel: responsavel || null,
                prioridade,
                status: 'PENDENTE',
                observacoes: obs || null
            }]);

            if (error) throw error;

            window.fecharModalBat('modalBatProgramar');
            notificar(`Troca programada para a ${grua}!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao programar troca: ' + err.message, 'error');
        }
    };

    window.cancelarProgramacaoTroca = async function(id) {
        if (!confirm('Cancelar esta programação de troca?')) return;
        const client = getClient();
        try {
            const { error } = await client.from('campo_baterias_programacao').update({ status: 'CANCELADA' }).eq('id', id);
            if (error) throw error;
            notificar('Programação cancelada.');
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao cancelar: ' + err.message, 'error');
        }
    };

    // ==================== EXPORTAÇÃO CSV ====================
    window.exportarHistoricoBateriasCSV = function() {
        if (movimentacoesCache.length === 0) {
            notificar('Sem registros para exportar.', 'warning');
            return;
        }
        const headers = ['Data/Hora', 'Tipo', 'Grua', 'Bateria Retirada', 'Bateria Instalada', 'Enviado Por', 'Responsavel', 'Horimetro', 'Motivo', 'Observacoes'];
        const rows = movimentacoesCache.map(m => [
            formatarDataHora(m.data_movimentacao),
            m.tipo,
            m.grua || '',
            m.bateria_retirada_codigo || '',
            m.bateria_instalada_codigo || '',
            m.enviado_por || '',
            m.responsavel_troca || '',
            m.horimetro_grua || '',
            m.motivo || '',
            (m.observacoes || '').replace(/[\r\n;]+/g, ' ')
        ]);

        const csv = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `historico_baterias_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };
})();