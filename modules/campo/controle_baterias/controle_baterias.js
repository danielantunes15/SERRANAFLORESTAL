// ==================== modules/campo/controle_baterias/controle_baterias.js ====================

(function() {
    const HORAS_CICLO_PADRAO = 72;
    const MS_CICLO_PADRAO = HORAS_CICLO_PADRAO * 60 * 60 * 1000;

    let bateriasCache = [];
    let movimentacoesCache = [];
    let programacoesCache = [];
    let gruasAtivasCache = [];
    let frotasTransporteCache = [];
    let timerAtualizacao = null;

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

    function escAttr(str) {
        return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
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

    function calcularTempoDecorridoTexto(iso) {
        if (!iso) return '-';
        const ms = Math.max(0, Date.now() - new Date(iso).getTime());
        const h = Math.floor(ms / 3600000);
        const m = Math.floor((ms % 3600000) / 60000);
        if (h >= 24) {
            const dias = Math.floor(h / 24);
            const hrRest = h % 24;
            return `${dias}d ${hrRest}h ${String(m).padStart(2, '0')}m`;
        }
        return `${h}h ${String(m).padStart(2, '0')}m`;
    }

    function toDatetimeLocalValue(dateObj = new Date()) {
        const pad = n => String(n).padStart(2, '0');
        return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
    }

    function renderBadgeConector(conector) {
        if (!conector) {
            return `<span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">Não informado</span>`;
        }
        const norm = String(conector).trim().toLowerCase();
        if (norm === 'verde') {
            return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"><i class="fas fa-plug"></i> Verde</span>`;
        }
        if (norm === 'cinza') {
            return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-slate-500/25 text-slate-200 border border-slate-400/40"><i class="fas fa-plug"></i> Cinza</span>`;
        }
        return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"><i class="fas fa-plug"></i> ${conector}</span>`;
    }

    function renderIconeBateriaGrafico(percentual, corHex, critico = false) {
        const fill = Math.max(percentual > 0 ? 8 : 0, Math.min(100, percentual));
        return `
            <span class="bat-cell-icon ${critico ? 'bat-critico-pulse' : ''}" title="${percentual}% de carga restante">
                <span class="bat-cell-body" style="border-color:${corHex};">
                    <span class="bat-cell-level" style="width:${fill}%; background:${corHex};"></span>
                </span>
                <span class="bat-cell-tip" style="background:${corHex};"></span>
            </span>
        `;
    }

    // Cálculo de CARGA (0% -> 100% em 72h)
    function calcularProgressoCarga(inicioIso) {
        if (!inicioIso) {
            return { percentual: 0, textoDecorrido: '0h 00m', textoRestante: '72h 00m restantes', concluida: false };
        }
        const inicio = new Date(inicioIso).getTime();
        const decorridoMs = Math.max(0, Date.now() - inicio);
        const restanteMs = Math.max(0, MS_CICLO_PADRAO - decorridoMs);

        const percentual = Math.min(100, Math.round((decorridoMs / MS_CICLO_PADRAO) * 100));
        const horasDec = Math.floor(decorridoMs / 3600000);
        const minsDec = Math.floor((decorridoMs % 3600000) / 60000);
        const horasRest = Math.floor(restanteMs / 3600000);
        const minsRest = Math.floor((restanteMs % 3600000) / 60000);

        return {
            percentual,
            textoDecorrido: `${horasDec}h ${String(minsDec).padStart(2, '0')}m`,
            textoRestante: restanteMs === 0 ? 'Carga 100% Concluída' : `${horasRest}h ${String(minsRest).padStart(2, '0')}m restantes`,
            concluida: restanteMs === 0
        };
    }

    // Cálculo de DESCARGA NA GRUA (100% -> 0% em 72h) com transição progressiva até vermelho
    function calcularStatusDescarga(instaladaIso) {
        if (!instaladaIso) {
            return {
                percentualRestante: 100,
                percentualDescarregado: 0,
                textoUso: '0h 00m em uso',
                textoRestante: '72h 00m restantes',
                nivel: 'ok',
                statusLabel: 'DESCARREGANDO',
                corHex: '#10b981',
                corBgSoft: 'rgba(16, 185, 129, 0.16)',
                corBorderSoft: 'rgba(16, 185, 129, 0.45)',
                vencida: false
            };
        }
        const inicio = new Date(instaladaIso).getTime();
        const usoMs = Math.max(0, Date.now() - inicio);
        const restanteMs = Math.max(0, MS_CICLO_PADRAO - usoMs);

        const percentualRestante = Math.max(0, Math.min(100, Math.round((restanteMs / MS_CICLO_PADRAO) * 100)));
        const percentualDescarregado = 100 - percentualRestante;
        const horasUso = Math.floor(usoMs / 3600000);
        const minsUso = Math.floor((usoMs % 3600000) / 60000);
        const horasRest = Math.floor(restanteMs / 3600000);
        const minsRest = Math.floor((restanteMs % 3600000) / 60000);

        let nivel = 'ok';
        let statusLabel = 'DESCARREGANDO';
        let corHex = '#10b981'; // Verde
        let corBgSoft = 'rgba(16, 185, 129, 0.16)';
        let corBorderSoft = 'rgba(16, 185, 129, 0.45)';

        if (restanteMs === 0 || percentualRestante <= 19) {
            nivel = 'critico';
            statusLabel = restanteMs === 0 ? 'DESCARREGADA — TROCAR' : 'CRÍTICA — DESCARREGANDO';
            corHex = '#ef4444'; // Vermelho intenso
            corBgSoft = 'rgba(239, 68, 68, 0.18)';
            corBorderSoft = 'rgba(239, 68, 68, 0.65)';
        } else if (percentualRestante <= 39) {
            nivel = 'alerta';
            statusLabel = 'CARGA BAIXA — DESCARREGANDO';
            corHex = '#f97316'; // Laranja -> alerta próximo do vermelho
            corBgSoft = 'rgba(249, 115, 22, 0.18)';
            corBorderSoft = 'rgba(249, 115, 22, 0.55)';
        } else if (percentualRestante <= 64) {
            nivel = 'medio';
            statusLabel = 'DESCARREGANDO';
            corHex = '#eab308'; // Amarelo
            corBgSoft = 'rgba(234, 179, 8, 0.16)';
            corBorderSoft = 'rgba(234, 179, 8, 0.50)';
        }

        return {
            percentualRestante,
            percentualDescarregado,
            textoUso: `${horasUso}h ${String(minsUso).padStart(2, '0')}m em uso`,
            textoRestante: restanteMs === 0 ? 'CICLO 72H VENCIDO — TROCAR AGORA' : `${horasRest}h ${String(minsRest).padStart(2, '0')}m restantes`,
            nivel,
            statusLabel,
            corHex,
            corBgSoft,
            corBorderSoft,
            vencida: restanteMs === 0
        };
    }

    function obterFrotaSelecionada(selectId, inputManualId) {
        const sel = document.getElementById(selectId);
        const inp = document.getElementById(inputManualId);
        if (!sel) return '';
        if (sel.value === '__OUTRO__') {
            return (inp?.value || '').trim().toUpperCase();
        }
        return (sel.value || '').trim();
    }

    window.alternarFrotaManual = function(selectId, inputManualId) {
        const sel = document.getElementById(selectId);
        const inp = document.getElementById(inputManualId);
        if (!sel || !inp) return;
        if (sel.value === '__OUTRO__') {
            inp.classList.remove('hidden');
            inp.focus();
        } else {
            inp.classList.add('hidden');
            inp.value = '';
        }
    };

    // ==================== INICIALIZAÇÃO ====================
    window.initCampoControleBaterias = async function() {
        if (timerAtualizacao) clearInterval(timerAtualizacao);

        await Promise.all([carregarGruasAtivas(), carregarFrotasTransporte()]);
        await window.carregarDadosBaterias(false);

        timerAtualizacao = setInterval(() => {
            if (window.__paginaAtualSGC !== 'campo_controle_baterias') {
                clearInterval(timerAtualizacao);
                return;
            }
            window.renderizarPainelGruas();
            window.renderizarTransito();
            renderizarSalaCarga();
            atualizarKPIs();
        }, 60000);
    };

    async function carregarGruasAtivas() {
        const idsSelects = ['batCadGrua', 'trocaGrua', 'progGrua'];
        const gruasSet = new Set();

        try {
            const client = getClient();
            const filialId = getFilialAtual();
            if (client) {
                let query = client
                    .from('frotas_documentos')
                    .select('placa, apelido, tipo_veiculo, ativo, data_fim')
                    .ilike('tipo_veiculo', 'Grua')
                    .eq('ativo', true)
                    .is('data_fim', null);

                if (filialId && !isNaN(parseInt(filialId, 10))) {
                    query = query.eq('filial_id', parseInt(filialId, 10));
                }

                const { data, error } = await query.order('apelido', { ascending: true });
                if (!error && data) {
                    data.forEach(g => {
                        const apelido = (g.apelido || '').trim().toUpperCase();
                        const placa = (g.placa || '').trim().toUpperCase();
                        let ident = '';
                        if (apelido && placa && apelido !== placa) {
                            ident = `${apelido} (${placa})`;
                        } else {
                            ident = apelido || placa;
                        }
                        if (ident) gruasSet.add(ident);
                    });
                }
            }
        } catch (e) {
            console.warn('[Controle de Baterias] Erro ao carregar gruas de frotas_documentos:', e);
        }

        bateriasCache.forEach(b => {
            if (b.grua_atual) gruasSet.add(String(b.grua_atual).trim().toUpperCase());
        });

        gruasAtivasCache = [...gruasSet].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

        const optionsHtml = `<option value="">Selecione a grua...</option>` +
            gruasAtivasCache.map(g => `<option value="${g}">${g}</option>`).join('');

        idsSelects.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                const valorAtual = el.value;
                el.innerHTML = optionsHtml;
                if (valorAtual) el.value = valorAtual;
            }
        });

        const selDestino = document.getElementById('envioCampoDestinoGrua');
        if (selDestino) {
            const valAtual = selDestino.value;
            selDestino.innerHTML = `<option value="">Selecione o destino...</option>` +
                `<option value="RESERVA / FRENTE DE CAMPO">RESERVA / FRENTE DE CAMPO</option>` +
                gruasAtivasCache.map(g => `<option value="${g}">${g}</option>`).join('');
            if (valAtual) selDestino.value = valAtual;
        }
    }

    async function carregarFrotasTransporte() {
        const idsSelectsFrota = ['envioCampoFrotaSelect', 'trocaFrotaRetorno', 'cargaFrotaTransporte'];
        const frotasMap = new Map();

        try {
            const client = getClient();
            const filialId = getFilialAtual();
            if (client) {
                let query = client
                    .from('frotas_documentos')
                    .select('placa, apelido, tipo_veiculo, ativo, data_fim')
                    .eq('ativo', true)
                    .is('data_fim', null);

                if (filialId && !isNaN(parseInt(filialId, 10))) {
                    query = query.eq('filial_id', parseInt(filialId, 10));
                }

                const { data, error } = await query.order('apelido', { ascending: true });
                if (!error && data) {
                    data.forEach(v => {
                        const tipo = (v.tipo_veiculo || '').trim();
                        const tipoNorm = tipo.toLowerCase();
                        // Ignora semirreboques/carretas na lista de veículos de apoio/transporte
                        if (tipoNorm.includes('semirreboque') || tipoNorm.includes('reboque') || tipoNorm.includes('carreta')) return;

                        const apelido = (v.apelido || '').trim().toUpperCase();
                        const placa = (v.placa || '').trim().toUpperCase();
                        let ident = '';
                        if (apelido && placa && apelido !== placa) {
                            ident = `${apelido} (${placa})`;
                        } else {
                            ident = apelido || placa;
                        }
                        if (ident) {
                            const label = tipo ? `${ident} — ${tipo}` : ident;
                            frotasMap.set(ident, label);
                        }
                    });
                }
            }
        } catch (e) {
            console.warn('[Controle de Baterias] Erro ao carregar frotas de transporte:', e);
        }

        bateriasCache.forEach(b => {
            if (b.frota_transito) {
                const f = String(b.frota_transito).trim().toUpperCase();
                if (f && !frotasMap.has(f)) frotasMap.set(f, f);
            }
        });

        frotasTransporteCache = [...frotasMap.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR', { numeric: true }));

        const optionsHtml = `<option value="">Selecione a frota / veículo...</option>` +
            frotasTransporteCache.map(([val, lbl]) => `<option value="${val}">${lbl}</option>`).join('') +
            `<option value="__OUTRO__">Outro veículo (digitar manualmente)...</option>`;

        idsSelectsFrota.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                const valAtual = el.value;
                el.innerHTML = optionsHtml;
                if (valAtual) el.value = valAtual;
            }
        });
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

            await Promise.all([carregarGruasAtivas(), carregarFrotasTransporte()]);
            atualizarKPIs();
            window.renderizarPainelGruas();
            window.renderizarTransito();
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
            gruas: { pane: 'abaBatGruas', btn: 'tabBtnGruas' },
            transito: { pane: 'abaBatTransito', btn: 'tabBtnTransito' },
            carga: { pane: 'abaBatCarga', btn: 'tabBtnCarga' },
            inventario: { pane: 'abaBatInventario', btn: 'tabBtnInventario' },
            programacao: { pane: 'abaBatProgramacao', btn: 'tabBtnProgramacao' },
            historico: { pane: 'abaBatHistorico', btn: 'tabBtnHistorico' }
        };

        const alvo = mapa[aba] || mapa.gruas;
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
        const transito = bateriasCache.filter(b => b.status === 'EM_TRANSITO');
        const transitoIda = transito.filter(b => b.sentido_transito === 'IDA_CAMPO');
        const transitoRetorno = transito.filter(b => b.sentido_transito !== 'IDA_CAMPO');
        const carregando = bateriasCache.filter(b => b.status === 'CARREGANDO');
        const instaladas = bateriasCache.filter(b => b.status === 'INSTALADA');
        const pendentes = programacoesCache.filter(p => p.status === 'PENDENTE');

        const prontas72h = carregando.filter(b => calcularProgressoCarga(b.inicio_carga_em).concluida).length;
        const criticasGruas = instaladas.filter(b => {
            const st = calcularStatusDescarga(b.instalada_em || b.updated_at || b.created_at);
            return st.nivel === 'critico';
        }).length;

        const setTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };

        setTxt('kpiBatTotalGruas', gruasAtivasCache.length);
        setTxt('kpiBatGruasCriticas', `${criticasGruas} p/ troca urgente`);
        setTxt('kpiBatTotal', ativas.length);
        setTxt('kpiBatEstoque', estoque.length);
        setTxt('kpiBatTransito', transito.length);
        setTxt('kpiBatTransitoDetalhe', `${transitoIda.length} p/ campo • ${transitoRetorno.length} p/ receber`);
        setTxt('kpiBatCarregando', carregando.length);
        setTxt('kpiBatProntasRetirar', `${prontas72h} atingiram 100%`);
        setTxt('kpiBatInstaladas', instaladas.length);
        setTxt('kpiBatProgramadas', pendentes.length);

        const badgeTransito = document.getElementById('badgeTabTransito');
        if (badgeTransito) {
            if (transito.length > 0) {
                badgeTransito.textContent = transito.length;
                badgeTransito.classList.remove('hidden');
            } else {
                badgeTransito.classList.add('hidden');
            }
        }
    }

    // ==================== ABA 1: PAINEL DAS GRUAS (DESCARGA 72H) ====================
    window.renderizarPainelGruas = function() {
        const grid = document.getElementById('gridPainelGruas');
        const lblAtt = document.getElementById('batUltimaAtualizacaoGruas');
        if (!grid) return;

        if (lblAtt) {
            lblAtt.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
        }

        const termo = (document.getElementById('filtroPainelGruas')?.value || '').trim().toLowerCase();

        const cardsData = gruasAtivasCache.map(nomeGrua => {
            const bats = bateriasCache.filter(b =>
                b.status === 'INSTALADA' &&
                String(b.grua_atual || '').trim().toUpperCase() === nomeGrua
            );

            // Verifica se já há bateria a caminho para esta grua
            const batsACaminho = bateriasCache.filter(b =>
                b.status === 'EM_TRANSITO' &&
                b.sentido_transito === 'IDA_CAMPO' &&
                String(b.destino_transito || '').trim().toUpperCase() === nomeGrua
            );

            let menorPercentual = 101;
            bats.forEach(b => {
                const st = calcularStatusDescarga(b.instalada_em || b.updated_at || b.created_at);
                if (st.percentualRestante < menorPercentual) menorPercentual = st.percentualRestante;
            });

            return {
                nomeGrua,
                baterias: bats,
                batsACaminho,
                menorPercentual: bats.length > 0 ? menorPercentual : 999
            };
        }).filter(item => {
            if (!termo) return true;
            const matchGrua = item.nomeGrua.toLowerCase().includes(termo);
            const matchBat = item.baterias.some(b => `${b.codigo} ${b.marca || ''} ${b.modelo || ''} ${b.tipo_conector || ''}`.toLowerCase().includes(termo));
            return matchGrua || matchBat;
        }).sort((a, b) => a.menorPercentual - b.menorPercentual);

        if (cardsData.length === 0) {
            grid.innerHTML = `
                <div class="col-span-full bg-slate-900/70 border border-slate-700/70 rounded-xl p-10 text-center text-slate-400">
                    <i class="fas fa-truck-loading text-4xl text-slate-600 mb-3"></i>
                    <p class="font-semibold text-slate-300">Nenhuma grua encontrada.</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = cardsData.map(item => {
            const semBat = item.baterias.length === 0;
            let estiloCard = 'border-color:rgba(51,65,85,0.8); background:rgba(15,23,42,0.75);';
            let badgeTopo = `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-slate-400">SEM BATERIA</span>`;

            if (!semBat) {
                if (item.menorPercentual <= 19) {
                    estiloCard = 'border-color:rgba(239,68,68,0.85); background:rgba(69,10,10,0.32);';
                    badgeTopo = `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bat-critico-pulse" style="background:rgba(239,68,68,0.25); color:#fca5a5; border:1px solid rgba(239,68,68,0.65);"><i class="fas fa-exclamation-triangle mr-1"></i>TROCA URGENTE</span>`;
                } else if (item.menorPercentual <= 39) {
                    estiloCard = 'border-color:rgba(249,115,22,0.7); background:rgba(67,20,7,0.24);';
                    badgeTopo = `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" style="background:rgba(249,115,22,0.22); color:#fdba74; border:1px solid rgba(249,115,22,0.55);"><i class="fas fa-arrow-trend-down mr-1"></i>CARGA BAIXA</span>`;
                } else if (item.menorPercentual <= 64) {
                    estiloCard = 'border-color:rgba(234,179,8,0.55); background:rgba(15,23,42,0.88);';
                    badgeTopo = `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" style="background:rgba(234,179,8,0.18); color:#fde047; border:1px solid rgba(234,179,8,0.45);"><i class="fas fa-arrow-down mr-1"></i>DESCARREGANDO</span>`;
                } else {
                    estiloCard = 'border-color:rgba(16,185,129,0.45); background:rgba(15,23,42,0.88);';
                    badgeTopo = `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" style="background:rgba(16,185,129,0.18); color:#6ee7b7; border:1px solid rgba(16,185,129,0.45);"><i class="fas fa-arrow-down mr-1"></i>DESCARREGANDO</span>`;
                }
            }

            const alertaACaminhoHtml = item.batsACaminho.length > 0
                ? `<div class="rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2" style="background:rgba(14,165,233,0.12); border:1px solid rgba(14,165,233,0.35); color:#bae6fd;">
                        <span><i class="fas fa-truck-fast mr-1" style="color:#38bdf8;"></i><strong>${item.batsACaminho[0].codigo}</strong> a caminho na frota <strong>${item.batsACaminho[0].frota_transito || '-'}</strong></span>
                        <button onclick="abrirModalInstalarDoTransito('${item.batsACaminho[0].id}')" class="px-2 py-0.5 rounded text-[11px] font-bold text-white" style="background:#0284c7;">Instalar</button>
                   </div>`
                : '';

            const bateriasHtml = semBat
                ? `<div class="rounded-lg bg-slate-950/60 border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
                        Nenhuma bateria vinculada a esta grua no momento.
                   </div>`
                : item.baterias.map(b => {
                    const inicioUso = b.instalada_em || b.updated_at || b.created_at;
                    const st = calcularStatusDescarga(inicioUso);
                    const prevTroca = b.previsao_troca_em || (inicioUso ? new Date(new Date(inicioUso).getTime() + MS_CICLO_PADRAO).toISOString() : null);

                    // Quando chega a 0%, exibe faixa vermelha cheia pulsante para alertar visualmente
                    const larguraBarra = st.vencida ? 100 : Math.max(4, st.percentualRestante);
                    const barraClass = `bat-bar-fill-descarga ${st.nivel === 'critico' ? 'bat-critico-pulse' : ''}`;

                    return `
                        <div class="rounded-lg bg-slate-950/75 p-3 space-y-2.5" style="border:1px solid ${st.corBorderSoft};">
                            <div class="flex items-start justify-between gap-2">
                                <div class="space-y-1">
                                    <div class="flex items-center flex-wrap gap-1.5">
                                        <span class="font-extrabold text-white text-sm">${b.codigo}</span>
                                        ${renderBadgeConector(b.tipo_conector)}
                                    </div>
                                    <div class="text-xs text-slate-400">${b.marca || ''} ${b.amperagem || ''}${b.posicao_grua ? ` • Pos: ${b.posicao_grua}` : ''}</div>
                                </div>
                                <div class="text-right shrink-0">
                                    <div class="flex items-center justify-end gap-1.5">
                                        ${renderIconeBateriaGrafico(st.percentualRestante, st.corHex, st.nivel === 'critico')}
                                        <span class="text-sm font-extrabold" style="color:${st.corHex};">${st.percentualRestante}%</span>
                                    </div>
                                    <span class="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide" style="background:${st.corBgSoft}; color:${st.corHex};">
                                        <i class="fas fa-arrow-down mr-0.5"></i>${st.statusLabel}
                                    </span>
                                </div>
                            </div>

                            <!-- Barra de descarregamento real com CSS inline garantido -->
                            <div class="space-y-1">
                                <div class="bat-bar-track" style="${st.vencida ? 'border-color:#ef4444; background:rgba(239,68,68,0.2);' : ''}">
                                    <div class="${barraClass}" style="width:${larguraBarra}%; background-color:${st.corHex};"></div>
                                </div>
                                <div class="flex justify-between text-[11px] text-slate-400">
                                    <span>${st.textoUso} <strong style="color:${st.corHex};">(-${st.percentualDescarregado}%)</strong></span>
                                    <span class="font-bold" style="color:${st.corHex};">${st.textoRestante}</span>
                                </div>
                            </div>

                            <div class="flex justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-800/80">
                                <span>Instalada: ${formatarDataHora(inicioUso)}</span>
                                <span>Próx. troca: ${formatarDataHora(prevTroca)}</span>
                            </div>
                        </div>
                    `;
                }).join('');

            const nomeGruaEsc = escAttr(item.nomeGrua);

            return `
                <div class="rounded-xl border p-4 shadow-lg flex flex-col justify-between gap-3" style="${estiloCard}">
                    <div class="space-y-3">
                        <div class="flex items-center justify-between gap-2">
                            <div class="flex items-center gap-2.5">
                                <div class="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                                    <i class="fas fa-truck-loading"></i>
                                </div>
                                <div>
                                    <h3 class="text-base font-extrabold text-white leading-tight">${item.nomeGrua}</h3>
                                    <span class="text-xs text-slate-400">${item.baterias.length} bateria(s) instalada(s)</span>
                                </div>
                            </div>
                            ${badgeTopo}
                        </div>

                        ${alertaACaminhoHtml}

                        <div class="space-y-2">
                            ${bateriasHtml}
                        </div>
                    </div>

                    <div class="flex gap-2 pt-1">
                        <button onclick="abrirModalTrocaPorGrua('${nomeGruaEsc}')" class="flex-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5">
                            <i class="fas fa-exchange-alt"></i> ${semBat ? 'Instalar Bateria' : 'Trocar Bateria'}
                        </button>
                        <button onclick="abrirModalEnviarCampo(null, '${nomeGruaEsc}')" style="background:#0e7490;" class="px-3 py-2 rounded-lg hover:opacity-90 text-white text-xs font-semibold transition" title="Enviar Bateria p/ esta Grua">
                            <i class="fas fa-paper-plane"></i>
                        </button>
                        <button onclick="abrirModalProgramarPorGrua('${nomeGruaEsc}')" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-purple-600 border border-slate-600 text-slate-200 hover:text-white text-xs font-semibold transition" title="Programar Troca">
                            <i class="fas fa-calendar-plus"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    };

    // ==================== ABA 2: EM TRÂNSITO (ENVIO P/ CAMPO & RECEBIMENTO) ====================
    window.renderizarTransito = function() {
        const gridIda = document.getElementById('gridBateriasIdaCampo');
        const gridRetorno = document.getElementById('gridBateriasTransito');
        const secaoIda = document.getElementById('secaoTransitoIdaCampo');
        const secaoRetorno = document.getElementById('secaoTransitoRetornoAlmox');
        const lblAtt = document.getElementById('batUltimaAtualizacaoTransito');
        if (!gridRetorno || !gridIda) return;

        if (lblAtt) {
            lblAtt.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
        }

        const busca = (document.getElementById('filtroTransitoBusca')?.value || '').trim().toLowerCase();
        const filtroSentido = document.getElementById('filtroTransitoSentido')?.value || '';

        const matchBusca = (b) => {
            if (!busca) return true;
            const txt = `${b.codigo} ${b.marca || ''} ${b.tipo_conector || ''} ${b.frota_transito || ''} ${b.destino_transito || ''} ${b.origem_transito || ''} ${b.transportador_por || ''} ${b.retirado_por || ''} ${b.enviado_carga_por || ''}`.toLowerCase();
            return txt.includes(busca);
        };

        const listaIda = bateriasCache
            .filter(b => b.status === 'EM_TRANSITO' && b.sentido_transito === 'IDA_CAMPO' && matchBusca(b))
            .sort((a, b) => new Date(a.enviado_transito_em || a.updated_at || 0) - new Date(b.enviado_transito_em || b.updated_at || 0));

        const listaRetorno = bateriasCache
            .filter(b => b.status === 'EM_TRANSITO' && b.sentido_transito !== 'IDA_CAMPO' && matchBusca(b))
            .sort((a, b) => new Date(a.enviado_transito_em || a.updated_at || 0) - new Date(b.enviado_transito_em || b.updated_at || 0));

        const elContIda = document.getElementById('contTransitoIdaCampo');
        const elContRet = document.getElementById('contTransitoRetornoAlmox');
        if (elContIda) elContIda.textContent = listaIda.length;
        if (elContRet) elContRet.textContent = listaRetorno.length;

        if (secaoIda) secaoIda.classList.toggle('hidden', filtroSentido === 'RETORNO_ALMOX');
        if (secaoRetorno) secaoRetorno.classList.toggle('hidden', filtroSentido === 'IDA_CAMPO');

        // Renderiza INDO PARA O CAMPO
        if (listaIda.length === 0) {
            gridIda.innerHTML = `
                <div class="col-span-full bg-slate-900/60 border border-dashed border-slate-700 rounded-xl p-8 text-center text-slate-400">
                    <i class="fas fa-paper-plane text-3xl text-slate-600 mb-2"></i>
                    <p class="font-semibold text-slate-300 text-sm">Nenhuma bateria em deslocamento para o campo.</p>
                    <p class="text-xs mt-1">Clique em <strong>Enviar Bateria p/ Campo</strong> para registrar uma saída do estoque e informar em qual frota está indo.</p>
                </div>
            `;
        } else {
            gridIda.innerHTML = listaIda.map(b => {
                const dtSaida = b.enviado_transito_em || b.updated_at;
                const tempoEmTransito = calcularTempoDecorridoTexto(dtSaida);

                return `
                    <div class="rounded-xl p-5 shadow-lg flex flex-col justify-between gap-4" style="border:1px solid rgba(14,165,233,0.55); background:rgba(15,23,42,0.88);">
                        <div class="space-y-3">
                            <div class="flex items-start justify-between gap-2">
                                <div class="space-y-1">
                                    <div class="flex items-center flex-wrap gap-2">
                                        <span class="text-lg font-extrabold text-white">${b.codigo}</span>
                                        ${renderBadgeConector(b.tipo_conector)}
                                    </div>
                                    <div class="text-xs text-slate-400">${b.marca || '-'} ${b.modelo || ''} • ${b.amperagem || '-'} (${b.voltagem || '12V'})</div>
                                </div>
                                <span class="px-2.5 py-1 rounded-full text-xs font-extrabold whitespace-nowrap" style="background:rgba(14,165,233,0.2); color:#7dd3fc; border:1px solid rgba(14,165,233,0.45);">
                                    <i class="fas fa-paper-plane mr-1"></i>INDO P/ CAMPO
                                </span>
                            </div>

                            <!-- Destaque da Frota transportadora -->
                            <div class="rounded-lg px-3 py-2 flex items-center justify-between gap-2" style="background:rgba(14,165,233,0.12); border:1px solid rgba(14,165,233,0.35);">
                                <span class="text-xs text-slate-300"><i class="fas fa-truck mr-1.5" style="color:#38bdf8;"></i>Frota transportando:</span>
                                <strong class="text-sm font-extrabold" style="color:#7dd3fc;">${b.frota_transito || 'Não informada'}</strong>
                            </div>

                            <div class="grid grid-cols-2 gap-2.5 text-xs bg-slate-950/70 rounded-lg p-3 border border-slate-800">
                                <div>
                                    <span class="text-slate-500 block">Destino (Grua / Frente)</span>
                                    <strong class="text-blue-300">${b.destino_transito || 'Campo'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Motorista / Portador</span>
                                    <strong class="text-cyan-300">${b.transportador_por || 'Não informado'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Enviado por (Almox.)</span>
                                    <strong class="text-white">${b.enviado_carga_por || b.retirado_por || 'Não informado'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Tempo em Trânsito</span>
                                    <strong class="text-amber-300">${tempoEmTransito}</strong>
                                </div>
                                <div class="col-span-2 pt-1 border-t border-slate-800/80 text-[11px] text-slate-400">
                                    Saída do almoxarifado: <strong class="text-slate-200">${formatarDataHora(dtSaida)}</strong>
                                </div>
                            </div>
                        </div>

                        <div class="flex gap-2">
                            <button onclick="abrirModalInstalarDoTransito('${b.id}')" class="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs md:text-sm font-bold transition flex items-center justify-center gap-1.5 shadow">
                                <i class="fas fa-exchange-alt"></i> Instalar na Grua
                            </button>
                            <button onclick="cancelarEnvioCampo('${b.id}', '${escAttr(b.codigo)}')" class="px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 text-slate-200 hover:text-white text-xs font-semibold transition" title="Cancelar envio e retornar ao estoque">
                                <i class="fas fa-undo"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // Renderiza RETORNO AO ALMOXARIFADO
        if (listaRetorno.length === 0) {
            gridRetorno.innerHTML = `
                <div class="col-span-full bg-slate-900/60 border border-dashed border-slate-700 rounded-xl p-8 text-center text-slate-400">
                    <i class="fas fa-truck-moving text-3xl text-slate-600 mb-2"></i>
                    <p class="font-semibold text-slate-300 text-sm">Nenhuma bateria retornando ao almoxarifado no momento.</p>
                    <p class="text-xs mt-1">Quando uma bateria for retirada de uma grua e enviada de volta, ela aparecerá aqui para confirmação de recebimento.</p>
                </div>
            `;
        } else {
            gridRetorno.innerHTML = listaRetorno.map(b => {
                const dtSaida = b.enviado_transito_em || b.updated_at;
                const tempoEmTransito = calcularTempoDecorridoTexto(dtSaida);

                return `
                    <div class="rounded-xl border border-cyan-500/50 bg-slate-900/85 p-5 shadow-lg flex flex-col justify-between gap-4">
                        <div class="space-y-3">
                            <div class="flex items-start justify-between gap-2">
                                <div class="space-y-1">
                                    <div class="flex items-center flex-wrap gap-2">
                                        <span class="text-lg font-extrabold text-white">${b.codigo}</span>
                                        ${renderBadgeConector(b.tipo_conector)}
                                    </div>
                                    <div class="text-xs text-slate-400">${b.marca || '-'} ${b.modelo || ''} • ${b.amperagem || '-'} (${b.voltagem || '12V'})</div>
                                </div>
                                <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 whitespace-nowrap">
                                    <i class="fas fa-truck-moving mr-1"></i>RETORNO ALMOX.
                                </span>
                            </div>

                            ${b.frota_transito ? `
                                <div class="rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 bg-slate-950/80 border border-slate-700 text-xs">
                                    <span class="text-slate-400"><i class="fas fa-truck mr-1 text-cyan-400"></i>Frota trazendo:</span>
                                    <strong class="text-cyan-300">${b.frota_transito}</strong>
                                </div>
                            ` : ''}

                            <div class="grid grid-cols-2 gap-2.5 text-xs bg-slate-950/70 rounded-lg p-3 border border-slate-800">
                                <div>
                                    <span class="text-slate-500 block">Retirada por (Campo)</span>
                                    <strong class="text-white">${b.retirado_por || b.enviado_carga_por || 'Não informado'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Quem está levando</span>
                                    <strong class="text-cyan-300">${b.transportador_por || 'Não informado'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Origem / Grua</span>
                                    <strong class="text-blue-300">${b.origem_transito || 'Campo / Avulso'}</strong>
                                </div>
                                <div>
                                    <span class="text-slate-500 block">Tempo em Trânsito</span>
                                    <strong class="text-amber-300">${tempoEmTransito}</strong>
                                </div>
                                <div class="col-span-2 pt-1 border-t border-slate-800/80 text-[11px] text-slate-400">
                                    Saída registrada em: <strong class="text-slate-200">${formatarDataHora(dtSaida)}</strong>
                                </div>
                            </div>
                        </div>

                        <button onclick="abrirModalConfirmarRecebimento('${b.id}')" class="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-bold transition flex items-center justify-center gap-2 shadow">
                            <i class="fas fa-clipboard-check"></i> Confirmar Recebimento
                        </button>
                    </div>
                `;
            }).join('');
        }
    };

    // ==================== ABA 3: SALA DE CARGA (72H) ====================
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
                    <p class="text-xs mt-1">Clique em "Enviar p/ Carga" ou confirme o recebimento de uma bateria em trânsito.</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = lista.map(b => {
            const prog = calcularProgressoCarga(b.inicio_carga_em);
            const borda = prog.concluida ? 'border-emerald-500/70 bg-emerald-950/20' : 'border-amber-500/40 bg-slate-900/80';
            const corBarraHex = prog.concluida ? '#10b981' : '#f59e0b';
            const badge = prog.concluida
                ? `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"><i class="fas fa-check-circle mr-1"></i>100% PRONTA</span>`
                : `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40"><i class="fas fa-bolt mr-1"></i>CARREGANDO (${prog.percentual}%)</span>`;

            return `
                <div class="rounded-xl border ${borda} p-5 shadow-lg flex flex-col justify-between gap-4">
                    <div class="space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div class="space-y-1">
                                <div class="flex items-center flex-wrap gap-2">
                                    <span class="text-lg font-extrabold text-white">${b.codigo}</span>
                                    ${renderBadgeConector(b.tipo_conector)}
                                </div>
                                <div class="text-xs text-slate-400">${b.marca || '-'} ${b.modelo || ''} • ${b.amperagem || '-'} (${b.voltagem || '12V'})</div>
                            </div>
                            ${badge}
                        </div>

                        <div>
                            <div class="flex justify-between text-xs font-semibold mb-1.5">
                                <span class="text-slate-300">Decorrido: ${prog.textoDecorrido} / 72h</span>
                                <span style="color:${corBarraHex};">${prog.textoRestante}</span>
                            </div>
                            <div class="bat-bar-track">
                                <div class="bat-bar-fill-carga" style="width:${Math.max(prog.percentual > 0 ? 4 : 0, prog.percentual)}%; background-color:${corBarraHex};"></div>
                            </div>
                        </div>

                        <div class="grid grid-cols-2 gap-2 text-xs bg-slate-950/60 rounded-lg p-3 border border-slate-800">
                            <div>
                                <span class="text-slate-500 block">Retirou / Enviou</span>
                                <strong class="text-slate-200">${b.retirado_por || b.enviado_carga_por || 'Não informado'}</strong>
                            </div>
                            <div>
                                <span class="text-slate-500 block">Recebido por</span>
                                <strong class="text-emerald-300">${b.recebido_por || 'Direto na oficina'}</strong>
                            </div>
                            <div>
                                <span class="text-slate-500 block">Transportador</span>
                                <strong class="text-cyan-300">${b.transportador_por || '-'}</strong>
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
                                <strong style="color:${corBarraHex};">${formatarDataHora(b.previsao_fim_carga_em)}</strong>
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

    // ==================== ABA 4: INVENTÁRIO ====================
    window.renderizarTabelaInventario = function() {
        const tbody = document.getElementById('tbodyBatInventario');
        if (!tbody) return;

        const busca = (document.getElementById('filtroBatBusca')?.value || '').trim().toLowerCase();
        const statusFiltro = document.getElementById('filtroBatStatus')?.value || '';
        const conectorFiltro = document.getElementById('filtroBatConector')?.value || '';

        const filtradas = bateriasCache.filter(b => {
            if (statusFiltro === 'EM_TRANSITO_CAMPO') {
                if (!(b.status === 'EM_TRANSITO' && b.sentido_transito === 'IDA_CAMPO')) return false;
            } else if (statusFiltro === 'EM_TRANSITO_ALMOX') {
                if (!(b.status === 'EM_TRANSITO' && b.sentido_transito !== 'IDA_CAMPO')) return false;
            } else if (statusFiltro && b.status !== statusFiltro) {
                return false;
            }
            if (conectorFiltro && (b.tipo_conector || '') !== conectorFiltro) return false;
            if (!busca) return true;
            const txt = `${b.codigo} ${b.marca || ''} ${b.modelo || ''} ${b.tipo_conector || ''} ${b.grua_atual || ''} ${b.origem_transito || ''} ${b.destino_transito || ''} ${b.frota_transito || ''} ${b.retirado_por || ''} ${b.transportador_por || ''} ${b.recebido_por || ''} ${b.enviado_carga_por || ''} ${b.observacoes || ''}`.toLowerCase();
            return txt.includes(busca);
        });

        if (filtradas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhuma bateria encontrada.</td></tr>`;
            return;
        }

        const badgeStatus = (b) => {
            if (b.status === 'ESTOQUE') return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300">ESTOQUE</span>`;
            if (b.status === 'EM_TRANSITO') {
                if (b.sentido_transito === 'IDA_CAMPO') {
                    return `<span class="px-2.5 py-1 rounded-full text-xs font-bold" style="background:rgba(14,165,233,0.2); color:#7dd3fc;">INDO P/ CAMPO</span>`;
                }
                return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-300">RETORNO ALMOX.</span>`;
            }
            if (b.status === 'INSTALADA') {
                const d = calcularStatusDescarga(b.instalada_em || b.updated_at || b.created_at);
                return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold" style="background:${d.corBgSoft}; color:${d.corHex}; border:1px solid ${d.corBorderSoft};"><i class="fas fa-arrow-down text-[10px]"></i>DESCARG. ${d.percentualRestante}%</span>`;
            }
            if (b.status === 'CARREGANDO') {
                const p = calcularProgressoCarga(b.inicio_carga_em);
                return `<span class="px-2.5 py-1 rounded-full text-xs font-bold ${p.concluida ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">CARGA ${p.percentual}%</span>`;
            }
            if (b.status === 'MANUTENCAO') return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-orange-500/20 text-orange-300">MANUTENÇÃO</span>`;
            return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300">DESCARTADA</span>`;
        };

        const renderLocalCol = (b) => {
            if (b.status === 'INSTALADA') {
                return `<strong class="text-blue-300">${b.grua_atual || '-'}</strong><span class="block text-slate-400">${b.posicao_grua || ''}</span>`;
            }
            if (b.status === 'EM_TRANSITO') {
                if (b.sentido_transito === 'IDA_CAMPO') {
                    return `<strong style="color:#7dd3fc;">Frota: ${b.frota_transito || '-'}</strong><span class="block text-slate-400">Destino: ${b.destino_transito || 'Campo'}</span>`;
                }
                return `<span class="text-cyan-300 font-semibold">Vindo de: ${b.origem_transito || 'Campo'}</span>${b.frota_transito ? `<span class="block text-slate-400">Frota: ${b.frota_transito}</span>` : ''}`;
            }
            if (b.status === 'CARREGANDO') {
                return `<span class="text-amber-300">${b.local_carga || 'Sala de Carga'}</span>`;
            }
            return 'Almoxarifado / Estoque';
        };

        const renderRastreioCol = (b) => {
            const partes = [];
            if (b.retirado_por || b.enviado_carga_por) partes.push(`Env/Ret: <strong>${b.retirado_por || b.enviado_carga_por}</strong>`);
            if (b.transportador_por) partes.push(`Lev: <strong class="text-cyan-300">${b.transportador_por}</strong>`);
            if (b.recebido_por) partes.push(`Rec: <strong class="text-emerald-300">${b.recebido_por}</strong>`);
            return partes.length > 0 ? partes.join(' • ') : (b.observacoes || '-');
        };

        tbody.innerHTML = filtradas.map(b => `
            <tr class="hover:bg-slate-800/50 transition">
                <td class="p-3.5 font-extrabold text-white">${b.codigo}</td>
                <td class="p-3.5">${b.marca || '-'} <span class="text-slate-400 text-xs block">${b.modelo || ''}</span></td>
                <td class="p-3.5 text-xs">${b.amperagem || '-'} / ${b.voltagem || '12V'}</td>
                <td class="p-3.5 whitespace-nowrap">${renderBadgeConector(b.tipo_conector)}</td>
                <td class="p-3.5 whitespace-nowrap">${badgeStatus(b)}</td>
                <td class="p-3.5 text-xs">${renderLocalCol(b)}</td>
                <td class="p-3.5 text-xs text-slate-300">${renderRastreioCol(b)}</td>
                <td class="p-3.5 text-right whitespace-nowrap space-x-1">
                    ${b.status === 'ESTOQUE'
                        ? `<button onclick="abrirModalEnviarCampo('${b.id}')" style="background:#0891b2;" class="px-2.5 py-1.5 rounded hover:opacity-90 text-white text-xs font-bold transition" title="Enviar para o Campo"><i class="fas fa-paper-plane"></i></button>`
                        : ''}
                    ${b.status === 'EM_TRANSITO' && b.sentido_transito === 'IDA_CAMPO'
                        ? `<button onclick="abrirModalInstalarDoTransito('${b.id}')" class="px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition" title="Instalar na Grua"><i class="fas fa-exchange-alt"></i></button>`
                        : ''}
                    ${b.status === 'EM_TRANSITO' && b.sentido_transito !== 'IDA_CAMPO'
                        ? `<button onclick="abrirModalConfirmarRecebimento('${b.id}')" class="px-2.5 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition" title="Confirmar Recebimento"><i class="fas fa-clipboard-check"></i></button>`
                        : ''}
                    ${b.status !== 'CARREGANDO' && b.status !== 'EM_TRANSITO' && b.status !== 'DESCARTADA'
                        ? `<button onclick="abrirModalEnviarCarga('${b.id}')" class="px-2.5 py-1.5 rounded bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white text-xs font-semibold transition" title="Enviar para Retorno / Carga"><i class="fas fa-bolt"></i></button>`
                        : ''}
                    <button onclick="imprimirEtiquetasQRCodeBaterias('${b.id}')" class="px-2.5 py-1.5 rounded bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-semibold transition" title="Imprimir Etiqueta QR Code"><i class="fas fa-qrcode"></i></button>
                    <button onclick="abrirModalNovaBateria('${b.id}')" class="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-blue-600 text-slate-200 text-xs font-semibold transition" title="Editar"><i class="fas fa-edit"></i></button>
                    <button onclick="excluirBateria('${b.id}', '${escAttr(b.codigo)}')" class="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-rose-600 text-slate-200 text-xs font-semibold transition" title="Excluir"><i class="fas fa-trash"></i></button>
                </td>
            </tr>
        `).join('');
    };

    // ==================== ABA 5: PROGRAMAÇÃO DE TROCAS ====================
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

    // ==================== ABA 6: HISTÓRICO ====================
    window.renderizarTabelaHistorico = function() {
        const tbody = document.getElementById('tbodyBatHistorico');
        if (!tbody) return;

        const busca = (document.getElementById('filtroHistBatBusca')?.value || '').trim().toLowerCase();
        const lista = movimentacoesCache.filter(m => {
            if (!busca) return true;
            const txt = `${m.tipo} ${m.grua || ''} ${m.frota_transito || ''} ${m.bateria_retirada_codigo || ''} ${m.bateria_instalada_codigo || ''} ${m.retirado_por || ''} ${m.transportador_por || ''} ${m.recebido_por || ''} ${m.enviado_por || ''} ${m.responsavel_troca || ''} ${m.motivo || ''}`.toLowerCase();
            return txt.includes(busca);
        });

        if (lista.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-slate-400">Nenhuma movimentação registrada.</td></tr>`;
            return;
        }

        const corTipo = (tipo) => {
            if (tipo === 'ENVIO_CAMPO') return 'style="color:#38bdf8;"';
            if (tipo === 'RECEBIMENTO_ALMOX') return 'class="p-3.5 font-bold text-cyan-400"';
            if (tipo === 'CANCELAMENTO_ENVIO_CAMPO') return 'class="p-3.5 font-bold text-rose-400"';
            return 'class="p-3.5 font-bold text-emerald-400"';
        };

        tbody.innerHTML = lista.map(m => {
            const transpInfo = [
                m.frota_transito ? `<span style="color:#7dd3fc;">[${m.frota_transito}]</span>` : '',
                m.transportador_por || ''
            ].filter(Boolean).join(' ');

            return `
                <tr class="hover:bg-slate-800/50 transition text-xs">
                    <td class="p-3.5 whitespace-nowrap text-slate-300">${formatarDataHora(m.data_movimentacao)}</td>
                    <td ${m.tipo === 'ENVIO_CAMPO' ? 'class="p-3.5 font-bold" style="color:#38bdf8;"' : corTipo(m.tipo)}>${m.tipo}</td>
                    <td class="p-3.5 font-bold text-blue-300">${m.grua || '-'}</td>
                    <td class="p-3.5 text-amber-300">${m.bateria_retirada_codigo || '-'}</td>
                    <td class="p-3.5 text-emerald-300">${m.bateria_instalada_codigo || '-'}</td>
                    <td class="p-3.5 font-semibold text-white">${m.retirado_por || m.enviado_por || m.responsavel_troca || '-'}</td>
                    <td class="p-3.5 text-cyan-300 font-semibold">${transpInfo || '-'}</td>
                    <td class="p-3.5 text-emerald-300 font-semibold">${m.recebido_por || '-'}</td>
                    <td class="p-3.5 text-slate-400">${m.horimetro_grua ? `Hor: ${m.horimetro_grua} • ` : ''}${m.motivo || ''} ${m.observacoes || ''}</td>
                </tr>
            `;
        }).join('');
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

    // ==================== ENVIO PARA O CAMPO (NOVO) ====================
    window.abrirModalEnviarCampo = function(batIdPreSelecionada = null, gruaDestinoPre = '') {
        const selBat = document.getElementById('envioCampoBatSelect');
        const disponiveis = bateriasCache.filter(b => b.status === 'ESTOQUE');

        selBat.innerHTML = disponiveis.length > 0
            ? `<option value="">Selecione a bateria pronta do estoque...</option>` +
              disponiveis.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} — ${b.marca || ''} ${b.amperagem || ''}</option>`).join('')
            : `<option value="">Nenhuma bateria pronta disponível no estoque</option>`;

        if (batIdPreSelecionada) selBat.value = batIdPreSelecionada;

        const selFrota = document.getElementById('envioCampoFrotaSelect');
        const inpFrotaMan = document.getElementById('envioCampoFrotaManual');
        if (selFrota) selFrota.value = '';
        if (inpFrotaMan) {
            inpFrotaMan.value = '';
            inpFrotaMan.classList.add('hidden');
        }

        const selDest = document.getElementById('envioCampoDestinoGrua');
        if (selDest) selDest.value = gruaDestinoPre || '';

        document.getElementById('envioCampoTransportador').value = '';
        document.getElementById('envioCampoEnviadoPor').value = getUsuarioLogadoNome();
        document.getElementById('envioCampoDataHora').value = toDatetimeLocalValue(new Date());
        document.getElementById('envioCampoObs').value = '';

        abrirModalBat('modalBatEnviarCampo');
    };

    window.salvarEnvioCampo = async function() {
        const client = getClient();
        const batId = document.getElementById('envioCampoBatSelect').value;
        const frota = obterFrotaSelecionada('envioCampoFrotaSelect', 'envioCampoFrotaManual');
        const destinoGrua = document.getElementById('envioCampoDestinoGrua').value.trim().toUpperCase();
        const transportador = document.getElementById('envioCampoTransportador').value.trim();
        const enviadoPor = document.getElementById('envioCampoEnviadoPor').value.trim();
        const dataHoraVal = document.getElementById('envioCampoDataHora').value;
        const obs = document.getElementById('envioCampoObs').value.trim();

        if (!batId) {
            notificar('Selecione a bateria pronta do estoque.', 'warning');
            return;
        }
        if (!frota) {
            notificar('Informe em qual frota/veículo a bateria está indo para o campo.', 'warning');
            return;
        }
        if (!destinoGrua || !transportador || !enviadoPor || !dataHoraVal) {
            notificar('Preencha o destino, motorista/portador, responsável pelo envio e data/hora.', 'warning');
            return;
        }

        const bat = bateriasCache.find(b => b.id === batId);
        const dtEnvio = new Date(dataHoraVal);

        try {
            const { error: errUpd } = await client.from('campo_baterias').update({
                status: 'EM_TRANSITO',
                sentido_transito: 'IDA_CAMPO',
                frota_transito: frota,
                destino_transito: destinoGrua,
                origem_transito: 'Almoxarifado / Estoque',
                grua_atual: null,
                instalada_em: null,
                previsao_troca_em: null,
                inicio_carga_em: null,
                previsao_fim_carga_em: null,
                enviado_transito_em: dtEnvio.toISOString(),
                enviado_carga_por: enviadoPor,
                retirado_por: enviadoPor,
                transportador_por: transportador,
                recebido_por: null,
                recebido_em: null,
                updated_at: new Date().toISOString()
            }).eq('id', batId);
            if (errUpd) throw errUpd;

            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'ENVIO_CAMPO',
                grua: destinoGrua,
                frota_transito: frota,
                bateria_instalada_id: batId,
                bateria_instalada_codigo: bat?.codigo || null,
                enviado_por: enviadoPor,
                retirado_por: enviadoPor,
                transportador_por: transportador,
                responsavel_troca: enviadoPor,
                data_movimentacao: dtEnvio.toISOString(),
                observacoes: `Enviada p/ campo na frota ${frota} (Destino: ${destinoGrua}) via ${transportador}. ${obs}`.trim()
            }]);

            window.fecharModalBat('modalBatEnviarCampo');
            notificar(`Bateria ${bat?.codigo || ''} enviada p/ campo na frota ${frota}!`);
            await window.carregarDadosBaterias(false);
            window.alternarAbaBaterias('transito');
        } catch (err) {
            notificar('Erro ao registrar envio para o campo: ' + err.message, 'error');
        }
    };

    window.cancelarEnvioCampo = async function(batId, codigo) {
        if (!confirm(`Cancelar o envio da bateria ${codigo} para o campo e retorná-la ao ESTOQUE?`)) return;
        const client = getClient();
        try {
            const { error } = await client.from('campo_baterias').update({
                status: 'ESTOQUE',
                sentido_transito: null,
                frota_transito: null,
                destino_transito: null,
                origem_transito: null,
                enviado_transito_em: null,
                transportador_por: null,
                updated_at: new Date().toISOString()
            }).eq('id', batId);
            if (error) throw error;

            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'CANCELAMENTO_ENVIO_CAMPO',
                bateria_instalada_id: batId,
                bateria_instalada_codigo: codigo,
                responsavel_troca: getUsuarioLogadoNome(),
                data_movimentacao: new Date().toISOString(),
                observacoes: 'Envio ao campo cancelado; bateria devolvida ao estoque.'
            }]);

            notificar(`Envio da bateria ${codigo} cancelado. Retornou ao estoque.`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao cancelar envio: ' + err.message, 'error');
        }
    };

    window.abrirModalInstalarDoTransito = function(batId) {
        const bat = bateriasCache.find(b => b.id === batId);
        if (!bat) return;
        const destinoValido = gruasAtivasCache.includes(String(bat.destino_transito || '').trim().toUpperCase())
            ? String(bat.destino_transito).trim().toUpperCase()
            : '';

        window.abrirModalTrocaBateria({
            grua: destinoValido,
            bateria_prevista_id: bat.id,
            responsavel: bat.transportador_por || getUsuarioLogadoNome(),
            observacoes: bat.frota_transito ? `Recebida no campo via frota ${bat.frota_transito}.` : ''
        });
    };

    // ==================== CRUD BATERIA ====================
    window.abrirModalNovaBateria = function(id = null) {
        const titulo = document.getElementById('tituloModalBatCadastro');
        const bat = id ? bateriasCache.find(b => b.id === id) : null;

        document.getElementById('batCadId').value = bat ? bat.id : '';
        document.getElementById('batCadCodigo').value = bat ? bat.codigo : '';
        document.getElementById('batCadStatus').value = bat ? bat.status : 'ESTOQUE';
        document.getElementById('batCadConector').value = bat ? (bat.tipo_conector || '') : '';
        document.getElementById('batCadMarca').value = bat ? (bat.marca || '') : '';
        document.getElementById('batCadModelo').value = bat ? (bat.modelo || '') : '';
        document.getElementById('batCadAmperagem').value = bat ? (bat.amperagem || '') : '';
        document.getElementById('batCadVoltagem').value = bat ? (bat.voltagem || '12V') : '12V';
        document.getElementById('batCadGrua').value = bat ? (bat.grua_atual || '') : '';
        document.getElementById('batCadPosicao').value = bat ? (bat.posicao_grua || '') : '';
        document.getElementById('batCadInstaladaEm').value = bat && bat.instalada_em
            ? toDatetimeLocalValue(new Date(bat.instalada_em))
            : toDatetimeLocalValue(new Date());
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
        const tipoConector = document.getElementById('batCadConector').value;

        if (!codigo) {
            notificar('Informe o código da bateria.', 'warning');
            return;
        }
        if (!tipoConector) {
            notificar('Selecione o tipo de conector (Verde, Cinza ou Padrão Nepomuceno).', 'warning');
            return;
        }

        const status = document.getElementById('batCadStatus').value;
        const gruaSelecionada = document.getElementById('batCadGrua').value.trim().toUpperCase() || null;
        const instaladaVal = document.getElementById('batCadInstaladaEm').value;
        const agora = new Date();

        const payload = {
            filial_id: getFilialAtual(),
            codigo,
            status,
            tipo_conector: tipoConector,
            marca: document.getElementById('batCadMarca').value.trim(),
            modelo: document.getElementById('batCadModelo').value.trim(),
            amperagem: document.getElementById('batCadAmperagem').value.trim(),
            voltagem: document.getElementById('batCadVoltagem').value,
            grua_atual: status === 'INSTALADA' ? gruaSelecionada : null,
            posicao_grua: document.getElementById('batCadPosicao').value.trim() || null,
            observacoes: document.getElementById('batCadObs').value.trim() || null,
            updated_at: agora.toISOString()
        };

        if (status === 'INSTALADA') {
            const dtInst = instaladaVal ? new Date(instaladaVal) : agora;
            payload.instalada_em = dtInst.toISOString();
            payload.previsao_troca_em = new Date(dtInst.getTime() + MS_CICLO_PADRAO).toISOString();
            payload.sentido_transito = null;
            payload.frota_transito = null;
            payload.destino_transito = null;
        } else {
            payload.instalada_em = null;
            payload.previsao_troca_em = null;
        }

        if (status === 'CARREGANDO' && !id) {
            payload.inicio_carga_em = agora.toISOString();
            payload.previsao_fim_carga_em = new Date(agora.getTime() + MS_CICLO_PADRAO).toISOString();
            payload.enviado_carga_por = getUsuarioLogadoNome();
            payload.local_carga = 'Sala de Baterias / Oficina';
        }

        if (status === 'EM_TRANSITO' && !id) {
            payload.sentido_transito = 'RETORNO_ALMOX';
            payload.enviado_transito_em = agora.toISOString();
            payload.retirado_por = getUsuarioLogadoNome();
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

    // ==================== ENVIAR PARA TRÂNSITO (RETORNO) / CARGA ====================
    window.alternarModoEnvioCarga = function() {
        const modo = document.getElementById('cargaModoEnvio')?.value || 'EM_TRANSITO';
        const wrapLocal = document.getElementById('wrapCargaLocal');
        const wrapFrota = document.getElementById('wrapCargaFrota');
        const lbl = document.getElementById('lblInfoCarga72h');

        if (modo === 'CARREGANDO') {
            wrapLocal?.classList.remove('hidden');
            wrapFrota?.classList.add('hidden');
            if (lbl) {
                lbl.textContent = 'A previsão de carga máxima será calculada automaticamente para +72 horas.';
                lbl.className = 'text-xs text-amber-400 mt-1';
            }
        } else {
            wrapLocal?.classList.add('hidden');
            wrapFrota?.classList.remove('hidden');
            if (lbl) {
                lbl.textContent = 'A bateria ficará em Trânsito (Retorno) até o almoxarifado confirmar o recebimento.';
                lbl.className = 'text-xs text-cyan-400 mt-1';
            }
        }
    };

    window.abrirModalEnviarCarga = function(batIdPreSelecionada = null) {
        const sel = document.getElementById('cargaBatSelect');
        const elegiveis = bateriasCache.filter(b => b.status !== 'CARREGANDO' && b.status !== 'EM_TRANSITO' && b.status !== 'DESCARTADA');

        sel.innerHTML = `<option value="">Selecione a bateria...</option>` +
            elegiveis.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} — ${b.marca || ''} (${b.status}${b.grua_atual ? ' / ' + b.grua_atual : ''})</option>`).join('');

        if (batIdPreSelecionada) sel.value = batIdPreSelecionada;

        document.getElementById('cargaModoEnvio').value = 'EM_TRANSITO';
        document.getElementById('cargaEnviadoPor').value = getUsuarioLogadoNome();
        document.getElementById('cargaTransportador').value = '';
        document.getElementById('cargaFrotaTransporte').value = '';
        const man = document.getElementById('cargaFrotaTransporteManual');
        if (man) { man.value = ''; man.classList.add('hidden'); }
        document.getElementById('cargaLocal').value = 'Sala de Baterias / Oficina';
        document.getElementById('cargaInicioDt').value = toDatetimeLocalValue(new Date());
        window.alternarModoEnvioCarga();

        abrirModalBat('modalBatCarga');
    };

    window.salvarEnvioCarga = async function() {
        const client = getClient();
        const batId = document.getElementById('cargaBatSelect').value;
        const modo = document.getElementById('cargaModoEnvio').value;
        const enviadoPor = document.getElementById('cargaEnviadoPor').value.trim();
        const transportador = document.getElementById('cargaTransportador').value.trim();
        const frota = obterFrotaSelecionada('cargaFrotaTransporte', 'cargaFrotaTransporteManual');
        const localCarga = document.getElementById('cargaLocal').value.trim() || 'Sala de Baterias';
        const inicioVal = document.getElementById('cargaInicioDt').value;

        if (!batId || !enviadoPor || !inicioVal) {
            notificar('Preencha a bateria, quem retirou/enviou e a data/hora.', 'warning');
            return;
        }
        if (modo === 'EM_TRANSITO' && !transportador) {
            notificar('Informe quem está levando a bateria para o almoxarifado.', 'warning');
            return;
        }

        const bat = bateriasCache.find(b => b.id === batId);
        const inicioDate = new Date(inicioVal);
        const fimDate = new Date(inicioDate.getTime() + MS_CICLO_PADRAO);

        try {
            if (modo === 'EM_TRANSITO') {
                const { error: errUpd } = await client.from('campo_baterias').update({
                    status: 'EM_TRANSITO',
                    sentido_transito: 'RETORNO_ALMOX',
                    frota_transito: frota || null,
                    destino_transito: 'Almoxarifado / Oficina',
                    grua_atual: null,
                    instalada_em: null,
                    previsao_troca_em: null,
                    inicio_carga_em: null,
                    previsao_fim_carga_em: null,
                    retirado_por: enviadoPor,
                    transportador_por: transportador,
                    enviado_transito_em: inicioDate.toISOString(),
                    origem_transito: bat?.grua_atual || 'Campo / Avulso',
                    recebido_por: null,
                    recebido_em: null,
                    enviado_carga_por: enviadoPor,
                    updated_at: new Date().toISOString()
                }).eq('id', batId);
                if (errUpd) throw errUpd;

                await client.from('campo_baterias_movimentacoes').insert([{
                    filial_id: getFilialAtual(),
                    tipo: 'ENVIO_TRANSITO',
                    grua: bat?.grua_atual || null,
                    frota_transito: frota || null,
                    bateria_retirada_id: batId,
                    bateria_retirada_codigo: bat?.codigo || null,
                    enviado_por: enviadoPor,
                    retirado_por: enviadoPor,
                    transportador_por: transportador,
                    responsavel_troca: getUsuarioLogadoNome(),
                    data_movimentacao: inicioDate.toISOString(),
                    observacoes: `Enviada ao almoxarifado por ${enviadoPor} via ${transportador}${frota ? ` (Frota: ${frota})` : ''}. Aguardando recebimento.`
                }]);

                notificar(`Bateria ${bat?.codigo || ''} em trânsito de retorno! Aguardando recebimento.`);
            } else {
                const { error: errUpd } = await client.from('campo_baterias').update({
                    status: 'CARREGANDO',
                    sentido_transito: null,
                    frota_transito: null,
                    destino_transito: null,
                    grua_atual: null,
                    instalada_em: null,
                    previsao_troca_em: null,
                    inicio_carga_em: inicioDate.toISOString(),
                    previsao_fim_carga_em: fimDate.toISOString(),
                    enviado_carga_por: enviadoPor,
                    retirado_por: enviadoPor,
                    transportador_por: transportador || null,
                    recebido_por: getUsuarioLogadoNome(),
                    recebido_em: inicioDate.toISOString(),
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
                    retirado_por: enviadoPor,
                    transportador_por: transportador || null,
                    recebido_por: getUsuarioLogadoNome(),
                    responsavel_troca: getUsuarioLogadoNome(),
                    data_movimentacao: inicioDate.toISOString(),
                    observacoes: `Início carga 72h em ${localCarga}. Previsão 100%: ${formatarDataHora(fimDate.toISOString())}`
                }]);

                notificar(`Bateria ${bat?.codigo || ''} enviada para carga (72h)!`);
            }

            window.fecharModalBat('modalBatCarga');
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao enviar bateria: ' + err.message, 'error');
        }
    };

    // ==================== CONFIRMAR RECEBIMENTO (ALMOXARIFADO) ====================
    window.alternarLocalRecebimento = function() {
        const destino = document.getElementById('recebDestino')?.value || 'CARREGANDO';
        const wrap = document.getElementById('wrapRecebLocalCarga');
        if (wrap) {
            if (destino === 'CARREGANDO') wrap.classList.remove('hidden');
            else wrap.classList.add('hidden');
        }
    };

    window.abrirModalConfirmarRecebimento = function(batId) {
        const bat = bateriasCache.find(b => b.id === batId);
        if (!bat) return;

        document.getElementById('recebBatId').value = bat.id;
        document.getElementById('recebRecebidoPor').value = getUsuarioLogadoNome();
        document.getElementById('recebDestino').value = 'CARREGANDO';
        document.getElementById('recebLocalCarga').value = 'Sala de Baterias / Oficina';
        document.getElementById('recebDataHora').value = toDatetimeLocalValue(new Date());
        document.getElementById('recebObs').value = '';
        window.alternarLocalRecebimento();

        const resumo = document.getElementById('recebResumoBat');
        if (resumo) {
            resumo.innerHTML = `
                <div class="flex items-center justify-between">
                    <span class="text-sm font-extrabold text-white">${bat.codigo}</span>
                    ${renderBadgeConector(bat.tipo_conector)}
                </div>
                <div class="text-slate-400">Origem: <strong class="text-blue-300">${bat.origem_transito || 'Campo'}</strong></div>
                ${bat.frota_transito ? `<div class="text-slate-400">Frota trazendo: <strong style="color:#7dd3fc;">${bat.frota_transito}</strong></div>` : ''}
                <div class="text-slate-400">Retirado por: <strong class="text-white">${bat.retirado_por || bat.enviado_carga_por || '-'}</strong></div>
                <div class="text-slate-400">Levando (Transp.): <strong class="text-cyan-300">${bat.transportador_por || '-'}</strong></div>
                <div class="text-slate-400">Saída: <strong class="text-slate-200">${formatarDataHora(bat.enviado_transito_em || bat.updated_at)}</strong></div>
            `;
        }

        abrirModalBat('modalBatRecebimento');
    };

    window.salvarConfirmacaoRecebimento = async function() {
        const client = getClient();
        const batId = document.getElementById('recebBatId').value;
        const recebidoPor = document.getElementById('recebRecebidoPor').value.trim();
        const destino = document.getElementById('recebDestino').value;
        const localCarga = document.getElementById('recebLocalCarga').value.trim() || 'Sala de Baterias / Oficina';
        const dataHoraVal = document.getElementById('recebDataHora').value;
        const obs = document.getElementById('recebObs').value.trim();

        if (!batId || !recebidoPor || !dataHoraVal) {
            notificar('Informe quem recebeu e a data/hora do recebimento.', 'warning');
            return;
        }

        const bat = bateriasCache.find(b => b.id === batId);
        const dtReceb = new Date(dataHoraVal);
        const dtFimCarga = new Date(dtReceb.getTime() + MS_CICLO_PADRAO);

        const payload = {
            status: destino,
            sentido_transito: null,
            frota_transito: null,
            destino_transito: null,
            recebido_por: recebidoPor,
            recebido_em: dtReceb.toISOString(),
            updated_at: new Date().toISOString()
        };

        if (destino === 'CARREGANDO') {
            payload.inicio_carga_em = dtReceb.toISOString();
            payload.previsao_fim_carga_em = dtFimCarga.toISOString();
            payload.local_carga = localCarga;
        } else {
            payload.inicio_carga_em = null;
            payload.previsao_fim_carga_em = null;
        }

        try {
            const { error: errUpd } = await client.from('campo_baterias').update(payload).eq('id', batId);
            if (errUpd) throw errUpd;

            const descDestino = destino === 'CARREGANDO'
                ? `Iniciada carga 72h em ${localCarga} (Prev. 100%: ${formatarDataHora(dtFimCarga.toISOString())}).`
                : (destino === 'ESTOQUE' ? 'Liberada direto para estoque.' : 'Encaminhada para manutenção.');

            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'RECEBIMENTO_ALMOX',
                grua: bat?.origem_transito || null,
                frota_transito: bat?.frota_transito || null,
                bateria_retirada_id: batId,
                bateria_retirada_codigo: bat?.codigo || null,
                enviado_por: bat?.retirado_por || bat?.enviado_carga_por || null,
                retirado_por: bat?.retirado_por || bat?.enviado_carga_por || null,
                transportador_por: bat?.transportador_por || null,
                recebido_por: recebidoPor,
                responsavel_troca: recebidoPor,
                data_movimentacao: dtReceb.toISOString(),
                observacoes: `${descDestino} ${obs}`.trim()
            }]);

            window.fecharModalBat('modalBatRecebimento');
            notificar(`Recebimento da bateria ${bat?.codigo || ''} confirmado por ${recebidoPor}!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao confirmar recebimento: ' + err.message, 'error');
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
                enviado_por: bat.retirado_por || bat.enviado_carga_por || null,
                retirado_por: bat.retirado_por || bat.enviado_carga_por || null,
                transportador_por: bat.transportador_por || null,
                recebido_por: bat.recebido_por || getUsuarioLogadoNome(),
                responsavel_troca: getUsuarioLogadoNome(),
                observacoes: `Carga finalizada com ${prog.percentual}% (${prog.textoDecorrido}). Liberada p/ estoque.`
            }]);

            notificar(`Bateria ${bat.codigo} liberada para o estoque!`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao concluir carga: ' + err.message, 'error');
        }
    };

    // ==================== TROCA / INSTALAÇÃO DE BATERIA NA GRUA ====================
    window.alternarCamposDestinoTroca = function() {
        const dest = document.getElementById('trocaDestinoRetirada')?.value || 'EM_TRANSITO';
        const wrapLocal = document.getElementById('wrapTrocaLocalCarga');
        const wrapFrota = document.getElementById('wrapTrocaFrotaRetorno');
        if (wrapLocal) {
            if (dest === 'CARREGANDO') wrapLocal.classList.remove('hidden');
            else wrapLocal.classList.add('hidden');
        }
        if (wrapFrota) {
            if (dest === 'EM_TRANSITO') wrapFrota.classList.remove('hidden');
            else wrapFrota.classList.add('hidden');
        }
    };

    window.aoSelecionarGruaNaTroca = function() {
        const gruaSel = document.getElementById('trocaGrua')?.value || '';
        const selRet = document.getElementById('trocaBatRetirada');
        if (!selRet || !gruaSel) return;

        const batNaGrua = bateriasCache.find(b =>
            b.status === 'INSTALADA' &&
            String(b.grua_atual || '').trim().toUpperCase() === gruaSel.toUpperCase()
        );
        if (batNaGrua) selRet.value = batNaGrua.id;
    };

    window.abrirModalTrocaPorGrua = function(nomeGrua) {
        window.abrirModalTrocaBateria({ grua: nomeGrua });
    };

    window.abrirModalTrocaBateria = function(progObj = null) {
        const selRet = document.getElementById('trocaBatRetirada');
        const selInst = document.getElementById('trocaBatInstalada');

        const instaladas = bateriasCache.filter(b => b.status === 'INSTALADA' || b.status === 'MANUTENCAO');
        const emTransitoCampo = bateriasCache.filter(b => b.status === 'EM_TRANSITO' && b.sentido_transito === 'IDA_CAMPO');
        const disponiveis = bateriasCache.filter(b => b.status === 'ESTOQUE');

        selRet.innerHTML = `<option value="">Nenhuma / Não cadastrada</option>` +
            instaladas.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} (${b.grua_atual || 'Sem grua'})</option>`).join('');

        let instOptions = `<option value="">Selecione a bateria a instalar...</option>`;
        if (emTransitoCampo.length > 0) {
            instOptions += `<optgroup label="Em Trânsito para o Campo">` +
                emTransitoCampo.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} — Frota: ${b.frota_transito || '-'} (Dest: ${b.destino_transito || 'Campo'})</option>`).join('') +
                `</optgroup>`;
        }
        if (disponiveis.length > 0) {
            instOptions += `<optgroup label="Prontas no Estoque">` +
                disponiveis.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} — ${b.marca || ''} ${b.amperagem || ''}</option>`).join('') +
                `</optgroup>`;
        }
        selInst.innerHTML = instOptions;

        document.getElementById('trocaProgramacaoId').value = progObj && progObj.id ? progObj.id : '';
        document.getElementById('trocaGrua').value = progObj && progObj.grua ? progObj.grua : '';
        document.getElementById('trocaDataHora').value = toDatetimeLocalValue(new Date());
        document.getElementById('trocaHorimetro').value = '';
        document.getElementById('trocaDestinoRetirada').value = 'EM_TRANSITO';
        document.getElementById('trocaRetiradoPor').value = progObj && progObj.responsavel ? progObj.responsavel : getUsuarioLogadoNome();
        document.getElementById('trocaTransportador').value = '';
        document.getElementById('trocaFrotaRetorno').value = '';
        const man = document.getElementById('trocaFrotaRetornoManual');
        if (man) { man.value = ''; man.classList.add('hidden'); }
        document.getElementById('trocaLocalCarga').value = 'Sala de Baterias / Oficina';
        document.getElementById('trocaResponsavel').value = progObj && progObj.responsavel ? progObj.responsavel : getUsuarioLogadoNome();
        document.getElementById('trocaObs').value = progObj && progObj.observacoes ? progObj.observacoes : '';
        window.alternarCamposDestinoTroca();

        if (progObj && progObj.bateria_prevista_id) {
            selInst.value = progObj.bateria_prevista_id;
        }

        if (progObj && progObj.grua) {
            window.aoSelecionarGruaNaTroca();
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
        const dataTrocaVal = document.getElementById('trocaDataHora').value;
        const batRetId = document.getElementById('trocaBatRetirada').value || null;
        const batInstId = document.getElementById('trocaBatInstalada').value || null;
        const destinoRetirada = document.getElementById('trocaDestinoRetirada').value;
        const retiradoPor = document.getElementById('trocaRetiradoPor').value.trim();
        const transportador = document.getElementById('trocaTransportador').value.trim();
        const frotaRetorno = obterFrotaSelecionada('trocaFrotaRetorno', 'trocaFrotaRetornoManual');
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
        if (batRetId && destinoRetirada === 'EM_TRANSITO' && !transportador) {
            notificar('Informe quem está levando a bateria retirada para o almoxarifado.', 'warning');
            return;
        }

        const batRet = batRetId ? bateriasCache.find(b => b.id === batRetId) : null;
        const batInst = bateriasCache.find(b => b.id === batInstId);
        const dtTroca = dataTrocaVal ? new Date(dataTrocaVal) : new Date();
        const dtProxTroca = new Date(dtTroca.getTime() + MS_CICLO_PADRAO);
        const quemRetirou = retiradoPor || responsavel;

        try {
            // 1. Atualiza bateria instalada (inicia ciclo de descarga de 72h imediatamente)
            const { error: errInst } = await client.from('campo_baterias').update({
                status: 'INSTALADA',
                grua_atual: grua,
                instalada_em: dtTroca.toISOString(),
                previsao_troca_em: dtProxTroca.toISOString(),
                inicio_carga_em: null,
                previsao_fim_carga_em: null,
                enviado_transito_em: null,
                origem_transito: null,
                sentido_transito: null,
                frota_transito: null,
                destino_transito: null,
                updated_at: new Date().toISOString()
            }).eq('id', batInstId);
            if (errInst) throw errInst;

            // 2. Atualiza bateria retirada conforme destino
            if (batRetId) {
                let updRet = {
                    grua_atual: null,
                    instalada_em: null,
                    previsao_troca_em: null,
                    retirado_por: quemRetirou,
                    transportador_por: transportador || null,
                    enviado_carga_por: quemRetirou,
                    updated_at: new Date().toISOString()
                };

                if (destinoRetirada === 'EM_TRANSITO') {
                    updRet.status = 'EM_TRANSITO';
                    updRet.sentido_transito = 'RETORNO_ALMOX';
                    updRet.frota_transito = frotaRetorno || null;
                    updRet.destino_transito = 'Almoxarifado / Oficina';
                    updRet.enviado_transito_em = dtTroca.toISOString();
                    updRet.origem_transito = grua;
                    updRet.inicio_carga_em = null;
                    updRet.previsao_fim_carga_em = null;
                    updRet.recebido_por = null;
                    updRet.recebido_em = null;
                } else if (destinoRetirada === 'CARREGANDO') {
                    updRet.status = 'CARREGANDO';
                    updRet.sentido_transito = null;
                    updRet.frota_transito = null;
                    updRet.destino_transito = null;
                    updRet.inicio_carga_em = dtTroca.toISOString();
                    updRet.previsao_fim_carga_em = dtProxTroca.toISOString();
                    updRet.local_carga = localCarga;
                    updRet.recebido_por = getUsuarioLogadoNome();
                    updRet.recebido_em = dtTroca.toISOString();
                } else {
                    updRet.status = 'MANUTENCAO';
                    updRet.sentido_transito = null;
                    updRet.frota_transito = null;
                    updRet.destino_transito = null;
                }

                const { error: errRet } = await client.from('campo_baterias').update(updRet).eq('id', batRetId);
                if (errRet) throw errRet;
            }

            // 3. Registra movimentação com rastreio completo
            await client.from('campo_baterias_movimentacoes').insert([{
                filial_id: getFilialAtual(),
                tipo: 'TROCA_GRUA',
                grua,
                frota_transito: frotaRetorno || (batInst?.frota_transito || null),
                bateria_retirada_id: batRetId,
                bateria_retirada_codigo: batRet ? batRet.codigo : null,
                bateria_instalada_id: batInstId,
                bateria_instalada_codigo: batInst ? batInst.codigo : null,
                enviado_por: quemRetirou,
                retirado_por: quemRetirou,
                transportador_por: transportador || null,
                recebido_por: destinoRetirada === 'CARREGANDO' ? getUsuarioLogadoNome() : null,
                responsavel_troca: responsavel,
                horimetro_grua: horimetro ? parseFloat(horimetro) : null,
                motivo,
                observacoes: obs || (destinoRetirada === 'EM_TRANSITO' ? 'Bateria retirada enviada ao almoxarifado (aguardando recebimento).' : null),
                data_movimentacao: dtTroca.toISOString()
            }]);

            // 4. Se veio de uma programação, marca como concluída
            if (progId) {
                await client.from('campo_baterias_programacao').update({ status: 'CONCLUIDA' }).eq('id', progId);
            }

            window.fecharModalBat('modalBatTroca');
            notificar(`Instalação/Troca registrada na ${grua}! Indicador de descarga 72h iniciado.`);
            await window.carregarDadosBaterias(false);
        } catch (err) {
            notificar('Erro ao registrar troca: ' + err.message, 'error');
        }
    };

    // ==================== PROGRAMAÇÃO DE TROCA ====================
    window.abrirModalProgramarPorGrua = function(nomeGrua) {
        window.abrirModalProgramarTroca(nomeGrua);
    };

    window.abrirModalProgramarTroca = function(gruaPreSelecionada = '') {
        const sel = document.getElementById('progBatPrevista');
        const candidatas = bateriasCache.filter(b => b.status === 'ESTOQUE' || b.status === 'CARREGANDO');

        sel.innerHTML = `<option value="">A definir no momento da troca</option>` +
            candidatas.map(b => `<option value="${b.id}">${b.codigo}${b.tipo_conector ? ' [' + b.tipo_conector + ']' : ''} (${b.status === 'ESTOQUE' ? 'Pronta' : 'Em Carga'})</option>`).join('');

        document.getElementById('progGrua').value = gruaPreSelecionada || '';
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
        const headers = ['Data/Hora', 'Tipo', 'Grua/Destino', 'Frota Transporte', 'Bateria Retirada', 'Bateria Instalada/Enviada', 'Retirou/Enviou', 'Levando (Transportador)', 'Recebeu (Almox)', 'Responsavel', 'Horimetro', 'Motivo', 'Observacoes'];
        const rows = movimentacoesCache.map(m => [
            formatarDataHora(m.data_movimentacao),
            m.tipo,
            m.grua || '',
            m.frota_transito || '',
            m.bateria_retirada_codigo || '',
            m.bateria_instalada_codigo || '',
            m.retirado_por || m.enviado_por || '',
            m.transportador_por || '',
            m.recebido_por || '',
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

    // ==================== ETIQUETAS QR CODE (COMPACTA HORIZONTAL) ====================
    window.imprimirEtiquetasQRCodeBaterias = function(batIdUnica = null) {
        const lista = batIdUnica
            ? bateriasCache.filter(b => b.id === batIdUnica)
            : bateriasCache.filter(b => b.status !== 'DESCARTADA');

        if (lista.length === 0) {
            notificar('Nenhuma bateria cadastrada para gerar QR Code.', 'warning');
            return;
        }

        const baseUrl = window.location.href.split('?')[0].replace(/index\.html$/i, '').replace(/\/?$/, '/');

        const etiquetasHtml = lista.map(b => {
            const urlConsulta = `${baseUrl}bateria_historico.html?id=${encodeURIComponent(b.id)}&codigo=${encodeURIComponent(b.codigo)}`;
            const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${encodeURIComponent(urlConsulta)}`;

            return `
                <div class="etiqueta-card">
                    <div class="etiqueta-info">
                        <div class="etiqueta-empresa">SERRANALOG FLORESTAL</div>
                        <div class="etiqueta-codigo">${b.codigo}</div>
                        <div class="etiqueta-conector">${(b.tipo_conector || 'N/I').toUpperCase()}</div>
                        <div class="etiqueta-spec">${b.amperagem || '-'} • ${b.voltagem || '12V'}</div>
                    </div>
                    <div class="etiqueta-qr">
                        <img src="${qrImgUrl}" alt="QR ${b.codigo}" />
                    </div>
                </div>
            `;
        }).join('');

        const win = window.open('', '_blank', 'width=920,height=680');
        if (!win) {
            notificar('Pop-up bloqueado! Libere pop-ups no navegador para imprimir as etiquetas.', 'warning');
            return;
        }

        win.document.write(`
            <!DOCTYPE html>
            <html lang="pt-br">
            <head>
                <meta charset="UTF-8">
                <title>Etiquetas QR Code — Baterias</title>
                <style>
                    * { box-sizing: border-box; font-family: 'Segoe UI', Arial, sans-serif; }
                    body { margin: 0; padding: 16px; background: #f1f5f9; color: #0f172a; }
                    .toolbar {
                        display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;
                        margin-bottom: 16px; padding: 10px 14px; background: #0f172a; color: #fff; border-radius: 10px;
                        font-size: 13px;
                    }
                    .toolbar-actions { display: flex; align-items: center; gap: 8px; }
                    .select-tam {
                        background: #1e293b; color: #fff; border: 1px solid #475569;
                        padding: 7px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;
                    }
                    .btn-print {
                        background: #10b981; color: #fff; border: none; padding: 8px 16px;
                        border-radius: 7px; font-weight: 700; cursor: pointer; font-size: 13px;
                    }
                    .grid-etiquetas {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 4mm;
                        align-items: flex-start;
                    }
                    .etiqueta-card {
                        width: 65mm;
                        height: 28mm;
                        display: flex;
                        flex-direction: row;
                        align-items: center;
                        justify-content: space-between;
                        background: #ffffff;
                        border: 1.5px solid #0f172a;
                        border-radius: 2mm;
                        padding: 2.2mm 2.8mm;
                        page-break-inside: avoid;
                        break-inside: avoid;
                        overflow: hidden;
                    }
                    .etiqueta-info {
                        flex: 1;
                        min-width: 0;
                        padding-right: 2mm;
                        display: flex;
                        flex-direction: column;
                        justify-content: center;
                    }
                    .etiqueta-empresa {
                        font-size: 6.5pt;
                        font-weight: 800;
                        letter-spacing: 0.4px;
                        color: #475569;
                        line-height: 1.1;
                        margin-bottom: 1mm;
                    }
                    .etiqueta-codigo {
                        font-size: 15pt;
                        font-weight: 900;
                        color: #0f172a;
                        line-height: 1.05;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        margin-bottom: 1mm;
                    }
                    .etiqueta-conector {
                        display: inline-block;
                        align-self: flex-start;
                        font-size: 6.8pt;
                        font-weight: 800;
                        background: #e2e8f0;
                        color: #0f172a;
                        padding: 0.5mm 1.5mm;
                        border-radius: 1mm;
                        margin-bottom: 0.8mm;
                        max-width: 100%;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                    .etiqueta-spec {
                        font-size: 7.2pt;
                        font-weight: 600;
                        color: #334155;
                        line-height: 1.1;
                    }
                    .etiqueta-qr {
                        width: 22mm;
                        height: 22mm;
                        flex-shrink: 0;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        border: 0.8px solid #cbd5e1;
                        border-radius: 1.2mm;
                        padding: 0.8mm;
                        background: #fff;
                    }
                    .etiqueta-qr img {
                        width: 100%;
                        height: 100%;
                        object-fit: contain;
                    }
                    body.tam-mini .etiqueta-card { width: 50mm; height: 22mm; padding: 1.5mm 2mm; }
                    body.tam-mini .etiqueta-empresa { font-size: 5.5pt; margin-bottom: 0.5mm; }
                    body.tam-mini .etiqueta-codigo { font-size: 11.5pt; margin-bottom: 0.6mm; }
                    body.tam-mini .etiqueta-conector { font-size: 5.8pt; padding: 0.3mm 1mm; margin-bottom: 0.5mm; }
                    body.tam-mini .etiqueta-spec { font-size: 6pt; }
                    body.tam-mini .etiqueta-qr { width: 17mm; height: 17mm; padding: 0.5mm; }
                    body.tam-media .etiqueta-card { width: 80mm; height: 35mm; padding: 3mm 3.5mm; }
                    body.tam-media .etiqueta-empresa { font-size: 7.5pt; margin-bottom: 1.2mm; }
                    body.tam-media .etiqueta-codigo { font-size: 18pt; margin-bottom: 1.2mm; }
                    body.tam-media .etiqueta-conector { font-size: 8pt; padding: 0.6mm 2mm; margin-bottom: 1mm; }
                    body.tam-media .etiqueta-spec { font-size: 8.5pt; }
                    body.tam-media .etiqueta-qr { width: 27mm; height: 27mm; padding: 1mm; }
                    @media print {
                        body { background: #fff; padding: 4mm; }
                        .toolbar { display: none !important; }
                    }
                </style>
            </head>
            <body>
                <div class="toolbar">
                    <div><strong>Etiquetas de Baterias (${lista.length})</strong> — Tamanho real em milímetros</div>
                    <div class="toolbar-actions">
                        <label for="selTamEtiqueta" style="font-size:12px; color:#cbd5e1;">Tamanho:</label>
                        <select id="selTamEtiqueta" class="select-tam" onchange="document.body.className = this.value">
                            <option value="tam-mini">Mini (50 × 22 mm)</option>
                            <option value="" selected>Compacta (65 × 28 mm)</option>
                            <option value="tam-media">Média (80 × 35 mm)</option>
                        </select>
                        <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
                    </div>
                </div>
                <div class="grid-etiquetas">${etiquetasHtml}</div>
            </body>
            </html>
        `);
        win.document.close();
    };
})();