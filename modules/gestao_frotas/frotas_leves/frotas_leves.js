// ==================== modules/gestao_frotas/frotas_leves/frotas_leves.js ====================

window.__flVeiculos = [];
window.__flMovimentacoes = [];
window.__flColaboradores = [];

function getFlSupabase() {
    if (window.supabaseClient && typeof window.supabaseClient.from === 'function') return window.supabaseClient;
    if (window._supabase && typeof window._supabase.from === 'function') return window._supabase;
    if (typeof supabase !== 'undefined' && supabase && typeof supabase.from === 'function') return supabase;
    if (typeof db !== 'undefined' && db) {
        if (db.supabase && typeof db.supabase.from === 'function') return db.supabase;
        if (db.client && typeof db.client.from === 'function') return db.client;
    }
    return null;
}

function getFlUser() {
    if (typeof window.currentUser !== 'undefined' && window.currentUser) return window.currentUser;
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return null;
}

function getFlFilialAtiva() {
    const u = getFlUser();
    if (!u) return null;
    if (u.filial_id) return u.filial_id;
    return null;
}

function getFlUsuarioLogado() {
    const u = getFlUser();
    if (u) return u.nome || u.username || 'Portaria';
    return 'Portaria';
}

function getFlAgoraDatetimeLocal() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function flCalcularTempoEmUso(isoSaida) {
    if (!isoSaida) return { texto: '-', horas: 0 };
    const inicio = new Date(isoSaida);
    if (isNaN(inicio.getTime())) return { texto: '-', horas: 0 };
    const diffMs = Math.max(0, Date.now() - inicio.getTime());
    const totalMin = Math.floor(diffMs / 60000);
    const dias = Math.floor(totalMin / 1440);
    const horas = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;

    let texto = '';
    if (dias > 0) texto = `${dias}d ${horas}h`;
    else if (horas > 0) texto = `${horas}h ${mins}min`;
    else texto = `${mins}min`;

    return { texto, horas: totalMin / 60 };
}

function flToast(msg, tipo = 'success') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({ icon: tipo === 'error' ? 'error' : 'success', title: msg, toast: true, position: 'top-end', showConfirmButton: false, timer: 3000, background: '#1e293b', color: '#f8fafc' });
    } else {
        alert(msg);
    }
}

function flFormatarDataHora(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function flEscaparHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function flNormalizarPlaca(placa) {
    return String(placa || '').trim().toUpperCase();
}

async function carregarColaboradoresAtivosFl() {
    const datalist = document.getElementById('flListaColaboradoresAtivos');
    try {
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = (await db.getColaboradores()) || [];
        } else {
            const supa = getFlSupabase();
            if (supa) {
                const filialId = getFlFilialAtiva();
                let q = supa.from('colaboradores').select('nome, funcao, status, filial_id');
                if (filialId) q = q.eq('filial_id', filialId);
                const { data } = await q;
                colabs = data || [];
            }
        }

        const ativos = colabs
            .filter(c => {
                if (!c || !c.nome) return false;
                const st = String(c.status || 'Ativo').trim().toLowerCase();
                return st !== 'inativo' && st !== 'desligado' && st !== 'demitido';
            })
            .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));

        window.__flColaboradores = ativos;

        if (datalist) {
            const nomesUnicos = new Set();
            const opcoes = [];
            ativos.forEach(c => {
                const nome = String(c.nome).trim();
                if (!nome || nomesUnicos.has(nome.toLowerCase())) return;
                nomesUnicos.add(nome.toLowerCase());
                const funcao = c.funcao ? ` (${flEscaparHtml(c.funcao)})` : '';
                opcoes.push(`<option value="${flEscaparHtml(nome)}">${flEscaparHtml(nome)}${funcao}</option>`);
            });
            datalist.innerHTML = opcoes.join('');
        }
    } catch (e) {
        console.warn('[Frotas Leves] Aviso ao carregar colaboradores:', e);
    }
}

window.initFrotaLeves = async function() {
    const supa = getFlSupabase();
    const filialId = getFlFilialAtiva();

    document.getElementById('flTelaChecklist')?.classList.add('hidden');
    document.getElementById('flTelaDetalheChecklist')?.classList.add('hidden');
    document.getElementById('flTelaPrincipal')?.classList.remove('hidden');

    carregarColaboradoresAtivosFl();

    let docsBase = [];
    try {
        if (typeof db !== 'undefined' && typeof db.getFrotasDocumentos === 'function') {
            docsBase = (await db.getFrotasDocumentos()) || [];
        }
    } catch (eDb) {
        console.warn('[Frotas Leves] Falha em db.getFrotasDocumentos, tentando direto no Supabase:', eDb);
    }

    if ((!docsBase || docsBase.length === 0) && supa) {
        try {
            let qDocs = supa.from('frotas_documentos').select('*');
            if (filialId) qDocs = qDocs.eq('filial_id', filialId);
            const { data, error } = await qDocs;
            if (!error && data) docsBase = data;
        } catch (eSupa) {
            console.warn('[Frotas Leves] Falha direta em frotas_documentos:', eSupa);
        }
    }

    const levesDocs = (docsBase || []).filter(v => {
        if (v.ativo === false) return false;
        const cat = String(v.tipo_veiculo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
        return cat.includes('LEVE');
    });

    const mapaCfg = new Map();
    const mapaCfgPorPlaca = new Map();
    if (supa) {
        try {
            let qCfg = supa.from('frotas_leves_config').select('*');
            if (filialId) qCfg = qCfg.eq('filial_id', filialId);
            const { data: configs, error: errCfg } = await qCfg;
            if (!errCfg && configs) {
                configs.forEach(c => {
                    if (c.frota_documento_id) mapaCfg.set(String(c.frota_documento_id), c);
                    if (c.placa) mapaCfgPorPlaca.set(flNormalizarPlaca(c.placa), c);
                });
            }
        } catch (eCfg) {
            console.warn('[Frotas Leves] Aviso frotas_leves_config:', eCfg);
        }
    }

    window.__flMovimentacoes = [];
    if (supa) {
        try {
            let qMov = supa.from('frotas_leves_movimentacoes').select('*').order('data_saida', { ascending: false }).limit(500);
            if (filialId) qMov = qMov.eq('filial_id', filialId);
            const { data: movs, error: errMov } = await qMov;
            if (!errMov && movs) {
                window.__flMovimentacoes = movs;
            }
        } catch (eMov) {
            console.warn('[Frotas Leves] Aviso frotas_leves_movimentacoes:', eMov);
        }
    }

    const movAbertaPorDoc = new Map();
    const movAbertaPorPlaca = new Map();
    window.__flMovimentacoes
        .filter(m => m.status === 'EM_ABERTO')
        .forEach(m => {
            if (m.frota_documento_id) movAbertaPorDoc.set(String(m.frota_documento_id), m);
            if (m.placa) movAbertaPorPlaca.set(flNormalizarPlaca(m.placa), m);
        });

    window.__flVeiculos = levesDocs.map(doc => {
        const docId = String(doc.id || doc.placa);
        const placaNorm = flNormalizarPlaca(doc.placa);
        const cfg = mapaCfg.get(docId) || mapaCfgPorPlaca.get(placaNorm) || {};
        const regime = cfg.regime_uso || 'COMPARTILHADO';
        const movAberta = movAbertaPorDoc.get(docId) || movAbertaPorPlaca.get(placaNorm) || null;

        let statusFinal = cfg.status || 'DISPONIVEL';
        if (movAberta) {
            statusFinal = 'EM_USO';
        } else if (statusFinal !== 'MANUTENCAO' && regime === 'FIXO') {
            statusFinal = 'EM_USO_FIXO';
        } else if (statusFinal === 'EM_USO' && !movAberta) {
            statusFinal = regime === 'FIXO' ? 'EM_USO_FIXO' : 'DISPONIVEL';
        }

        return {
            doc_id: docId,
            filial_id: doc.filial_id || null,
            placa: placaNorm,
            modelo: doc.marca_modelo || 'Modelo não informado',
            apelido: doc.apelido || '',
            cor: doc.cor || '',
            regime_uso: regime,
            motorista_fixo: cfg.motorista_fixo || '',
            setor_responsavel: cfg.setor_responsavel || '',
            km_atual: Number(cfg.km_atual || 0),
            status: statusFinal,
            mov_aberta: movAberta,
            observacoes: cfg.observacoes || ''
        };
    }).sort((a, b) => a.placa.localeCompare(b.placa));

    atualizarKpisFrotaLeve();
    renderizarPortariaFrotaLeve();
    renderizarTabelaVeiculosLeves();
    renderizarHistoricoFrotaLeve();

    if (typeof window.carregarChecklistsRealizadosFL === 'function') {
        window.carregarChecklistsRealizadosFL();
    }
    if (typeof window.carregarAlertasSistema === 'function') {
        window.carregarAlertasSistema(false);
    }
};

function atualizarKpisFrotaLeve() {
    const total = window.__flVeiculos.length;
    const disponiveis = window.__flVeiculos.filter(v => v.status === 'DISPONIVEL').length;
    const emAberto = window.__flMovimentacoes.filter(m => m.status === 'EM_ABERTO');
    const fixosEmUso = window.__flVeiculos.filter(v => v.status === 'EM_USO_FIXO').length;
    const emprestimos = emAberto.filter(m => m.tipo_utilizacao === 'EMPRESTIMO_FIXO').length;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('flKpiTotal', total);
    set('flKpiDisponiveis', disponiveis);
    set('flKpiEmUso', emAberto.length + fixosEmUso);
    set('flKpiEmprestimos', emprestimos);
}

window.alternarAbaFrotaLeve = function(aba) {
    ['portaria', 'veiculos', 'historico', 'checklists'].forEach(id => {
        const div = document.getElementById('flAba' + id.charAt(0).toUpperCase() + id.slice(1));
        const btn = document.getElementById('flTabBtn' + id.charAt(0).toUpperCase() + id.slice(1));
        if (div) div.classList.toggle('hidden', id !== aba);
        if (btn) {
            btn.className = id === aba
                ? 'px-4 py-2.5 rounded-lg text-sm font-bold bg-emerald-600 text-white cursor-pointer transition flex items-center gap-2'
                : 'px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer transition flex items-center gap-2';
        }
    });

    if (aba === 'checklists' && typeof window.carregarChecklistsRealizadosFL === 'function') {
        window.carregarChecklistsRealizadosFL();
    }
};

window.renderizarPortariaFrotaLeve = function() {
    const containerCirc = document.getElementById('flListaEmCirculacao');
    const containerPatio = document.getElementById('flListaDisponiveisPatio');
    const containerFixos = document.getElementById('flListaFixosPortaria');
    const wrapFixos = document.getElementById('flSecaoFixosWrap');

    const busca = (document.getElementById('flBuscaPortaria')?.value || '').toLowerCase().trim();

    const emAberto = window.__flMovimentacoes.filter(m => {
        if (m.status !== 'EM_ABERTO') return false;
        if (!busca) return true;
        return (
            (m.placa || '').toLowerCase().includes(busca) ||
            (m.modelo || '').toLowerCase().includes(busca) ||
            (m.condutor_atual || '').toLowerCase().includes(busca) ||
            (m.motorista_fixo || '').toLowerCase().includes(busca) ||
            (m.destino || '').toLowerCase().includes(busca)
        );
    });

    const disponiveisPatio = window.__flVeiculos.filter(v => {
        if (v.status !== 'DISPONIVEL') return false;
        if (!busca) return true;
        return (
            (v.placa || '').toLowerCase().includes(busca) ||
            (v.modelo || '').toLowerCase().includes(busca) ||
            (v.apelido || '').toLowerCase().includes(busca) ||
            (v.setor_responsavel || '').toLowerCase().includes(busca)
        );
    });

    const fixosEmUso = window.__flVeiculos.filter(v => {
        if (v.status !== 'EM_USO_FIXO') return false;
        if (!busca) return true;
        return (
            (v.placa || '').toLowerCase().includes(busca) ||
            (v.modelo || '').toLowerCase().includes(busca) ||
            (v.motorista_fixo || '').toLowerCase().includes(busca) ||
            (v.setor_responsavel || '').toLowerCase().includes(busca)
        );
    });

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('flBadgeQtdAndamento', emAberto.length);
    setTxt('flBadgeQtdPatio', disponiveisPatio.length);
    setTxt('flBadgeQtdFixos', fixosEmUso.length);

    // 1. Viagens em Andamento (Aguardando Chegada)
    if (containerCirc) {
        if (emAberto.length === 0) {
            containerCirc.innerHTML = `
                <div class="col-span-full bg-slate-800/50 border border-dashed border-slate-700 rounded-2xl p-6 text-center text-slate-400">
                    <i class="fas fa-check-circle text-2xl text-emerald-500/60 mb-1.5"></i>
                    <p class="font-semibold text-slate-300 text-sm">Nenhuma viagem aberta aguardando chegada.</p>
                    <p class="text-xs mt-0.5">Selecione um veículo no pátio abaixo para iniciar uma saída.</p>
                </div>
            `;
        } else {
            containerCirc.innerHTML = emAberto.map(m => {
                const tempo = flCalcularTempoEmUso(m.data_saida);
                const corTempo = tempo.horas >= 12
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-sky-500/15 text-sky-300 border-sky-500/30';

                let badgeTipo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">Compartilhado</span>`;
                if (m.tipo_utilizacao === 'TITULAR') {
                    badgeTipo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Titular (Fixo)</span>`;
                } else if (m.tipo_utilizacao === 'EMPRESTIMO_FIXO') {
                    badgeTipo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40"><i class="fas fa-exclamation-circle mr-1"></i>Empréstimo</span>`;
                }

                return `
                    <div class="bg-slate-800/90 border ${m.tipo_utilizacao === 'EMPRESTIMO_FIXO' ? 'border-amber-500/50' : 'border-sky-500/40'} rounded-2xl p-4 flex flex-col justify-between gap-3.5 shadow-lg">
                        <div class="space-y-2.5">
                            <div class="flex items-start justify-between gap-2">
                                <div>
                                    <div class="text-lg font-extrabold text-white tracking-wide">${flEscaparHtml(m.placa)}</div>
                                    <div class="text-xs text-slate-400">${flEscaparHtml(m.modelo || '-')}</div>
                                </div>
                                <div class="flex flex-col items-end gap-1">
                                    ${badgeTipo}
                                    <span class="px-2 py-0.5 rounded-full text-[11px] font-bold border ${corTempo}" title="Tempo fora">
                                        <i class="far fa-clock mr-1"></i>${tempo.texto}
                                    </span>
                                </div>
                            </div>
                            <div class="pt-2.5 border-t border-slate-700/70 text-xs space-y-1.5">
                                <div class="flex justify-between gap-2">
                                    <span class="text-slate-400">Condutor:</span>
                                    <strong class="text-white text-right">${flEscaparHtml(m.condutor_atual)}</strong>
                                </div>
                                ${m.motorista_fixo ? `
                                <div class="flex justify-between gap-2">
                                    <span class="text-slate-400">Titular Fixo:</span>
                                    <span class="text-slate-300 text-right">${flEscaparHtml(m.motorista_fixo)}</span>
                                </div>` : ''}
                                <div class="flex justify-between gap-2">
                                    <span class="text-slate-400">Destino:</span>
                                    <span class="text-slate-200 text-right">${flEscaparHtml(m.destino)}</span>
                                </div>
                                <div class="flex justify-between gap-2">
                                    <span class="text-slate-400">Início:</span>
                                    <span class="text-slate-300">${flFormatarDataHora(m.data_saida)}</span>
                                </div>
                                <div class="flex justify-between gap-2">
                                    <span class="text-slate-400">KM Saída / Comb.:</span>
                                    <span class="text-slate-300 font-mono">${Number(m.km_saida || 0).toLocaleString('pt-BR')} km • ${flEscaparHtml(m.combustivel_saida || '-')}</span>
                                </div>
                            </div>
                        </div>
                        <button onclick="abrirModalRetornoFrotaLeve('${m.id}')" class="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow cursor-pointer">
                            <i class="fas fa-flag-checkered"></i> Finalizar Viagem (Registrar Chegada)
                        </button>
                    </div>
                `;
            }).join('');
        }
    }

    // 2. Veículos Disponíveis no Pátio (Saída Rápida)
    if (containerPatio) {
        if (disponiveisPatio.length === 0) {
            containerPatio.innerHTML = `
                <div class="col-span-full bg-slate-800/40 border border-slate-700/60 rounded-xl p-5 text-center text-xs text-slate-400">
                    Nenhum veículo compartilhado disponível no pátio no momento.
                </div>
            `;
        } else {
            containerPatio.innerHTML = disponiveisPatio.map(v => `
                <div class="bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 hover:border-emerald-500/40 rounded-xl p-3.5 flex flex-col justify-between gap-3 transition">
                    <div>
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-base font-extrabold text-white tracking-wide">${flEscaparHtml(v.placa)}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">No Pátio</span>
                        </div>
                        <div class="text-xs text-slate-400 truncate mt-0.5">${flEscaparHtml(v.modelo)} ${v.apelido ? `• ${flEscaparHtml(v.apelido)}` : ''}</div>
                        <div class="text-[11px] text-slate-400 mt-1.5 font-mono">
                            <i class="fas fa-tachometer-alt text-slate-500 mr-1"></i>${Number(v.km_atual || 0).toLocaleString('pt-BR')} km
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <button onclick="abrirModalSaidaFrotaLeve('${v.doc_id}')" class="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer">
                            <i class="fas fa-play"></i> Sair
                        </button>
                        <button onclick="abrirModalChecklistFL('${v.doc_id}')" class="py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer">
                            <i class="fas fa-clipboard-check"></i> Checklist
                        </button>
                    </div>
                </div>
            `).join('');
        }
    }

    // 3. Veículos com Motoristas Fixos
    if (wrapFixos && containerFixos) {
        if (fixosEmUso.length === 0) {
            wrapFixos.classList.add('hidden');
        } else {
            wrapFixos.classList.remove('hidden');
            containerFixos.innerHTML = fixosEmUso.map(v => `
                <div class="bg-slate-800/80 border border-emerald-500/30 rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div class="space-y-2">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-base font-extrabold text-white tracking-wide">${flEscaparHtml(v.placa)} ${v.apelido ? `<span class="text-xs font-normal text-emerald-400">(${flEscaparHtml(v.apelido)})</span>` : ''}</div>
                                <div class="text-xs text-slate-400">${flEscaparHtml(v.modelo || '-')}</div>
                            </div>
                            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <i class="fas fa-user-check mr-1"></i>Fixo
                            </span>
                        </div>
                        <div class="pt-2 border-t border-slate-700/70 text-xs space-y-1.5">
                            <div class="flex justify-between">
                                <span class="text-slate-400">Titular:</span>
                                <strong class="text-emerald-300">${flEscaparHtml(v.motorista_fixo || 'Não definido')}</strong>
                            </div>
                            <div class="flex justify-between">
                                <span class="text-slate-400">Setor:</span>
                                <span class="text-slate-300">${flEscaparHtml(v.setor_responsavel || '-')}</span>
                            </div>
                            <div class="flex justify-between">
                                <span class="text-slate-400">KM Atual:</span>
                                <span class="text-slate-300 font-mono">${Number(v.km_atual || 0).toLocaleString('pt-BR')} km</span>
                            </div>
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <button onclick="abrirModalSaidaFrotaLeve('${v.doc_id}')" class="py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer">
                            <i class="fas fa-exchange-alt"></i> Registrar Saída
                        </button>
                        <button onclick="abrirModalChecklistFL('${v.doc_id}')" class="py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer">
                            <i class="fas fa-clipboard-check"></i> Checklist
                        </button>
                    </div>
                </div>
            `).join('');
        }
    }
};

window.renderizarTabelaVeiculosLeves = function() {
    const tbody = document.getElementById('flTbodyVeiculos');
    if (!tbody) return;

    const busca = (document.getElementById('flBuscaVeiculos')?.value || '').toLowerCase().trim();
    const regime = document.getElementById('flFiltroRegime')?.value || '';

    const lista = window.__flVeiculos.filter(v => {
        if (regime && v.regime_uso !== regime) return false;
        if (!busca) return true;
        return (
            (v.placa || '').toLowerCase().includes(busca) ||
            (v.modelo || '').toLowerCase().includes(busca) ||
            (v.apelido || '').toLowerCase().includes(busca) ||
            (v.motorista_fixo || '').toLowerCase().includes(busca) ||
            (v.setor_responsavel || '').toLowerCase().includes(busca)
        );
    });

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center text-slate-400">Nenhum veículo na categoria "Frota Leve" encontrado em Cadastros e Documentos.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(v => {
        const badgeRegime = v.regime_uso === 'FIXO'
            ? `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-300">Motorista Fixo</span>`
            : `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-sky-500/15 text-sky-300">Compartilhado</span>`;

        let badgeStatus = `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-400">Disponível</span>`;
        if (v.status === 'EM_USO_FIXO') {
            badgeStatus = `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Em uso (Fixo)</span>`;
        } else if (v.status === 'EM_USO') {
            if (v.mov_aberta && v.mov_aberta.tipo_utilizacao === 'EMPRESTIMO_FIXO') {
                badgeStatus = `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-amber-500/20 text-amber-300">Emprestado (${flEscaparHtml(v.mov_aberta.condutor_atual)})</span>`;
            } else {
                badgeStatus = `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-sky-500/15 text-sky-400">Em Circulação</span>`;
            }
        } else if (v.status === 'MANUTENCAO') {
            badgeStatus = `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/15 text-rose-400">Manutenção</span>`;
        }

        const podeSair = v.status === 'DISPONIVEL' || v.status === 'EM_USO_FIXO';

        return `
            <tr class="hover:bg-slate-700/30">
                <td class="p-3.5">
                    <div class="font-bold text-white">${flEscaparHtml(v.placa)} ${v.apelido ? `<span class="text-xs font-normal text-emerald-400">(${flEscaparHtml(v.apelido)})</span>` : ''}</div>
                    <div class="text-xs text-slate-400">${flEscaparHtml(v.modelo)} ${v.cor ? '• ' + flEscaparHtml(v.cor) : ''}</div>
                </td>
                <td class="p-3.5">${badgeRegime}</td>
                <td class="p-3.5">
                    <div class="text-slate-200 font-medium">${flEscaparHtml(v.motorista_fixo || 'Uso Coletivo')}</div>
                    <div class="text-xs text-slate-400">${flEscaparHtml(v.setor_responsavel || '-')}</div>
                </td>
                <td class="p-3.5 font-mono text-slate-200">${Number(v.km_atual || 0).toLocaleString('pt-BR')} km</td>
                <td class="p-3.5">${badgeStatus}</td>
                <td class="p-3.5 text-right space-x-1 whitespace-nowrap">
                    ${podeSair ? `
                        <button onclick="abrirModalSaidaFrotaLeve('${v.doc_id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-xs font-semibold cursor-pointer" title="${v.status === 'EM_USO_FIXO' ? 'Registrar Empréstimo / Saída' : 'Iniciar Saída'}">
                            <i class="fas fa-play"></i>
                        </button>` : ''}
                    ${v.mov_aberta ? `
                        <button onclick="abrirModalRetornoFrotaLeve('${v.mov_aberta.id}')" class="px-2.5 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/45 text-sky-300 text-xs font-semibold cursor-pointer" title="Finalizar Viagem">
                            <i class="fas fa-flag-checkered"></i>
                        </button>` : ''}
                    <button onclick="abrirModalChecklistFL('${v.doc_id}')" class="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 text-xs font-semibold cursor-pointer" title="Preencher Checklist">
                        <i class="fas fa-clipboard-check"></i>
                    </button>
                    <button onclick="abrirModalConfigVeiculoLeve('${v.doc_id}')" class="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs cursor-pointer" title="Configurar Motorista Fixo / KM">
                        <i class="fas fa-user-cog"></i> Configurar
                    </button>
                </td>
            </tr>
        `;
    }).join('');
};

window.renderizarHistoricoFrotaLeve = function() {
    const tbody = document.getElementById('flTbodyHistorico');
    if (!tbody) return;

    const busca = (document.getElementById('flBuscaHistorico')?.value || '').toLowerCase().trim();
    const tipo = document.getElementById('flFiltroTipoUso')?.value || '';
    const dtIni = document.getElementById('flFiltroDataInicio')?.value || '';
    const dtFim = document.getElementById('flFiltroDataFim')?.value || '';

    const lista = window.__flMovimentacoes.filter(m => {
        if (tipo && m.tipo_utilizacao !== tipo) return false;
        if (dtIni && m.data_saida && m.data_saida.slice(0, 10) < dtIni) return false;
        if (dtFim && m.data_saida && m.data_saida.slice(0, 10) > dtFim) return false;
        if (!busca) return true;
        return (
            (m.placa || '').toLowerCase().includes(busca) ||
            (m.condutor_atual || '').toLowerCase().includes(busca) ||
            (m.motorista_fixo || '').toLowerCase().includes(busca) ||
            (m.destino || '').toLowerCase().includes(busca)
        );
    });

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhum registro encontrado no diário de bordo.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(m => {
        const tipoLabel = m.tipo_utilizacao === 'TITULAR'
            ? `<span class="text-emerald-400 text-xs font-semibold">Titular</span>`
            : (m.tipo_utilizacao === 'EMPRESTIMO_FIXO'
                ? `<span class="text-amber-400 text-xs font-semibold">Empréstimo (Fixo: ${flEscaparHtml(m.motorista_fixo || '-')})</span>`
                : `<span class="text-sky-400 text-xs font-semibold">Compartilhado</span>`);

        const statusBadge = m.status === 'EM_ABERTO'
            ? `<button onclick="abrirModalRetornoFrotaLeve('${m.id}')" class="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-600/25 hover:bg-sky-600/45 text-sky-300 border border-sky-500/40 cursor-pointer">Finalizar</button>`
            : `<span class="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/20 text-emerald-300">Concluído</span>`;

        return `
            <tr class="hover:bg-slate-700/30">
                <td class="p-3">
                    <div class="font-bold text-white">${flEscaparHtml(m.placa)}</div>
                    <div class="text-xs text-slate-400">${flEscaparHtml(m.modelo || '-')}</div>
                </td>
                <td class="p-3">
                    <div class="font-medium text-slate-200">${flEscaparHtml(m.condutor_atual)}</div>
                    <div>${tipoLabel}</div>
                </td>
                <td class="p-3 text-slate-300">${flEscaparHtml(m.destino)}</td>
                <td class="p-3 text-xs text-slate-300">
                    <div><strong class="text-emerald-400">I:</strong> ${flFormatarDataHora(m.data_saida)}</div>
                    <div><strong class="text-sky-400">F:</strong> ${flFormatarDataHora(m.data_retorno)}</div>
                </td>
                <td class="p-3 text-xs font-mono text-slate-200">
                    <div>${Number(m.km_saida || 0).toLocaleString('pt-BR')} → ${m.km_retorno ? Number(m.km_retorno).toLocaleString('pt-BR') : '...'}</div>
                    ${m.km_rodado != null ? `<div class="text-emerald-400 font-bold">+${Number(m.km_rodado).toLocaleString('pt-BR')} km</div>` : ''}
                </td>
                <td class="p-3 text-xs text-slate-400">
                    <div>S: ${flEscaparHtml(m.porteiro_saida || '-')}</div>
                    ${m.porteiro_retorno ? `<div>R: ${flEscaparHtml(m.porteiro_retorno)}</div>` : ''}
                </td>
                <td class="p-3">${statusBadge}</td>
            </tr>
        `;
    }).join('');
};

// ==================== MODAIS E AÇÕES ====================

window.fecharModalFl = function(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
};

window.toggleCampoMotoristaFixo = function() {
    const regime = document.getElementById('flCfgRegime')?.value;
    const wrap = document.getElementById('flWrapMotoristaFixo');
    if (wrap) wrap.classList.toggle('hidden', regime !== 'FIXO');
};

window.abrirModalConfigVeiculoLeve = function(docId) {
    const veic = window.__flVeiculos.find(v => v.doc_id === String(docId));
    if (!veic) return;

    document.getElementById('flCfgDocId').value = veic.doc_id;
    document.getElementById('flCfgPlaca').value = veic.placa;
    document.getElementById('flCfgFilialId').value = veic.filial_id || '';
    document.getElementById('flCfgResumoPlaca').textContent = `${veic.placa} ${veic.apelido ? '— ' + veic.apelido : ''}`;
    document.getElementById('flCfgResumoModelo').textContent = `${veic.modelo} ${veic.cor ? '• ' + veic.cor : ''}`;
    document.getElementById('flCfgRegime').value = veic.regime_uso || 'COMPARTILHADO';
    document.getElementById('flCfgMotoristaFixo').value = veic.motorista_fixo || '';
    document.getElementById('flCfgSetor').value = veic.setor_responsavel || '';
    document.getElementById('flCfgKm').value = veic.km_atual || 0;
    document.getElementById('flCfgStatus').value = (veic.status === 'MANUTENCAO') ? 'MANUTENCAO' : 'DISPONIVEL';
    document.getElementById('flCfgObs').value = veic.observacoes || '';

    toggleCampoMotoristaFixo();
    document.getElementById('modalFlConfig').classList.remove('hidden');
};

window.salvarConfigVeiculoLeve = async function() {
    const supa = getFlSupabase();
    if (!supa) return;

    const docId = document.getElementById('flCfgDocId').value;
    const placa = document.getElementById('flCfgPlaca').value;
    const filialIdRaw = document.getElementById('flCfgFilialId').value;
    const regime_uso = document.getElementById('flCfgRegime').value;
    const motorista_fixo = regime_uso === 'FIXO' ? document.getElementById('flCfgMotoristaFixo').value.trim() : null;
    const setor_responsavel = document.getElementById('flCfgSetor').value.trim();
    const km_atual = parseFloat(document.getElementById('flCfgKm').value || 0);
    const statusSelecionado = document.getElementById('flCfgStatus').value;
    const observacoes = document.getElementById('flCfgObs').value.trim();

    if (regime_uso === 'FIXO' && !motorista_fixo) {
        flToast('Informe o nome do Motorista Fixo.', 'error');
        return;
    }

    const statusFinal = (statusSelecionado !== 'MANUTENCAO' && regime_uso === 'FIXO')
        ? 'EM_USO_FIXO'
        : statusSelecionado;

    const payload = {
        frota_documento_id: docId,
        filial_id: filialIdRaw ? parseInt(filialIdRaw, 10) : getFlFilialAtiva(),
        placa,
        regime_uso,
        motorista_fixo,
        setor_responsavel,
        km_atual,
        status: statusFinal,
        observacoes,
        atualizado_em: new Date().toISOString()
    };

    try {
        const { error } = await supa
            .from('frotas_leves_config')
            .upsert([payload], { onConflict: 'frota_documento_id' });
        if (error) throw error;

        fecharModalFl('modalFlConfig');
        flToast(`Configuração de ${placa} salva!`);
        await initFrotaLeves();
    } catch (e) {
        console.error(e);
        flToast('Erro ao salvar configuração: ' + e.message, 'error');
    }
};

window.abrirModalSaidaFrotaLeve = function(docIdPre = null) {
    const disponiveis = window.__flVeiculos.filter(v => v.status === 'DISPONIVEL' || v.status === 'EM_USO_FIXO');
    if (disponiveis.length === 0) {
        flToast('Não há veículos leves disponíveis para saída no momento.', 'error');
        return;
    }

    const sel = document.getElementById('flSaidaVeiculo');
    sel.innerHTML = `<option value="">Selecione um veículo...</option>` + disponiveis.map(v => `
        <option value="${v.doc_id}">${v.placa} - ${v.modelo} ${v.regime_uso === 'FIXO' ? `(Fixo: ${v.motorista_fixo})` : '(Compartilhado)'}</option>
    `).join('');

    document.getElementById('flSaidaCondutor').value = '';
    document.getElementById('flSaidaDataHora').value = getFlAgoraDatetimeLocal();
    document.getElementById('flSaidaKm').value = '';
    document.getElementById('flSaidaDestino').value = '';
    document.getElementById('flSaidaObs').value = '';
    document.getElementById('flInfoMotoristaFixoBox').classList.add('hidden');
    document.getElementById('flAlertaEmprestimo').classList.add('hidden');

    if (docIdPre) {
        sel.value = String(docIdPre);
        aoSelecionarVeiculoSaida();
    }

    document.getElementById('modalFlSaida').classList.remove('hidden');
};

window.aoSelecionarVeiculoSaida = function() {
    const docId = document.getElementById('flSaidaVeiculo').value;
    const veic = window.__flVeiculos.find(v => v.doc_id === String(docId));
    const box = document.getElementById('flInfoMotoristaFixoBox');
    const nomeEl = document.getElementById('flInfoMotoristaFixoNome');

    if (!veic) {
        box.classList.add('hidden');
        return;
    }

    document.getElementById('flSaidaKm').value = veic.km_atual || 0;

    if (veic.regime_uso === 'FIXO' && veic.motorista_fixo) {
        nomeEl.textContent = veic.motorista_fixo;
        box.classList.remove('hidden');
    } else {
        box.classList.add('hidden');
    }
    verificarAlertaEmprestimo();
};

window.usarMotoristaFixoNaSaida = function() {
    const nome = document.getElementById('flInfoMotoristaFixoNome').textContent;
    document.getElementById('flSaidaCondutor').value = nome;
    verificarAlertaEmprestimo();
};

window.verificarAlertaEmprestimo = function() {
    const docId = document.getElementById('flSaidaVeiculo').value;
    const veic = window.__flVeiculos.find(v => v.doc_id === String(docId));
    const condutor = (document.getElementById('flSaidaCondutor').value || '').trim().toLowerCase();
    const alerta = document.getElementById('flAlertaEmprestimo');

    if (veic && veic.regime_uso === 'FIXO' && veic.motorista_fixo && condutor && condutor !== veic.motorista_fixo.trim().toLowerCase()) {
        alerta.classList.remove('hidden');
    } else {
        alerta.classList.add('hidden');
    }
};

async function inserirMovimentacaoComFallback(supa, payload) {
    let { error } = await supa.from('frotas_leves_movimentacoes').insert([payload]);
    if (error && (error.code === 'PGRST204' || String(error.message || '').includes('frota_documento_id'))) {
        const payloadSemDocId = { ...payload };
        delete payloadSemDocId.frota_documento_id;
        const retry = await supa.from('frotas_leves_movimentacoes').insert([payloadSemDocId]);
        error = retry.error;
    }
    if (error) throw error;
}

window.confirmarSaidaFrotaLeve = async function() {
    const supa = getFlSupabase();
    if (!supa) return;

    const docId = document.getElementById('flSaidaVeiculo').value;
    const veic = window.__flVeiculos.find(v => v.doc_id === String(docId));
    const condutor = document.getElementById('flSaidaCondutor').value.trim();
    const dataHoraSaidaVal = document.getElementById('flSaidaDataHora').value;
    const kmSaida = parseFloat(document.getElementById('flSaidaKm').value);
    const combustivel = document.getElementById('flSaidaCombustivel').value;
    const destino = document.getElementById('flSaidaDestino').value.trim();
    const obs = document.getElementById('flSaidaObs').value.trim();

    if (!veic || !condutor || isNaN(kmSaida) || !destino || !dataHoraSaidaVal) {
        flToast('Preencha Veículo, Condutor, Horário de Início, KM de Saída e Destino.', 'error');
        return;
    }

    const dtSaida = new Date(dataHoraSaidaVal);
    if (isNaN(dtSaida.getTime())) {
        flToast('Horário de Início inválido.', 'error');
        return;
    }

    let tipoUtilizacao = 'COMPARTILHADO';
    if (veic.regime_uso === 'FIXO') {
        const fixoNorm = (veic.motorista_fixo || '').trim().toLowerCase();
        tipoUtilizacao = (condutor.toLowerCase() === fixoNorm) ? 'TITULAR' : 'EMPRESTIMO_FIXO';
    }

    const btn = document.getElementById('btnConfirmarSaidaFL');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        const movPayload = {
            filial_id: veic.filial_id || getFlFilialAtiva(),
            frota_documento_id: veic.doc_id,
            placa: veic.placa,
            modelo: veic.modelo,
            regime_veiculo: veic.regime_uso,
            motorista_fixo: veic.motorista_fixo || null,
            condutor_atual: condutor,
            tipo_utilizacao: tipoUtilizacao,
            destino,
            km_saida: kmSaida,
            combustivel_saida: combustivel,
            data_saida: dtSaida.toISOString(),
            porteiro_saida: getFlUsuarioLogado(),
            obs_saida: obs,
            status: 'EM_ABERTO'
        };

        await inserirMovimentacaoComFallback(supa, movPayload);

        const { error: errCfg } = await supa.from('frotas_leves_config').upsert([{
            frota_documento_id: veic.doc_id,
            filial_id: veic.filial_id || getFlFilialAtiva(),
            placa: veic.placa,
            regime_uso: veic.regime_uso,
            motorista_fixo: veic.motorista_fixo || null,
            setor_responsavel: veic.setor_responsavel || null,
            km_atual: kmSaida,
            status: 'EM_USO',
            atualizado_em: new Date().toISOString()
        }], { onConflict: 'frota_documento_id' });
        if (errCfg) console.warn('[Frotas Leves] Aviso ao atualizar config na saída:', errCfg);

        fecharModalFl('modalFlSaida');
        flToast(`Saída iniciada para ${veic.placa}!`);
        await initFrotaLeves();
    } catch (e) {
        console.error(e);
        flToast('Erro ao registrar saída: ' + e.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check"></i> Confirmar Saída';
        }
    }
};

window.atualizarPreviewKmRodado = function() {
    const kmSaida = parseFloat(document.getElementById('flRetornoKmSaidaVal')?.value || 0);
    const kmRetorno = parseFloat(document.getElementById('flRetornoKm')?.value);
    const preview = document.getElementById('flRetornoPreviewKmRodado');
    if (!preview) return;

    if (!isNaN(kmRetorno) && kmRetorno >= kmSaida) {
        const rodado = Number((kmRetorno - kmSaida).toFixed(1));
        preview.textContent = `Distância percorrida nesta viagem: +${rodado.toLocaleString('pt-BR')} km`;
        preview.classList.remove('hidden');
    } else {
        preview.classList.add('hidden');
    }
};

window.abrirModalRetornoFrotaLeve = function(movId) {
    const mov = window.__flMovimentacoes.find(m => String(m.id) === String(movId));
    if (!mov) return;

    const veic = window.__flVeiculos.find(v =>
        (mov.frota_documento_id && v.doc_id === String(mov.frota_documento_id)) ||
        v.placa === flNormalizarPlaca(mov.placa)
    );

    document.getElementById('flRetornoMovId').value = mov.id;
    document.getElementById('flRetornoDocId').value = mov.frota_documento_id || (veic ? veic.doc_id : '');
    document.getElementById('flRetornoPlaca').value = mov.placa;
    document.getElementById('flRetornoFilialId').value = mov.filial_id || '';
    document.getElementById('flRetornoKmSaidaVal').value = mov.km_saida;
    document.getElementById('flRetornoDataSaidaVal').value = mov.data_saida || '';
    document.getElementById('flRetornoResumoVeiculo').textContent = `${mov.placa} — ${mov.modelo || ''}`;
    document.getElementById('flRetornoResumoCondutor').textContent = `Condutor: ${mov.condutor_atual} • Destino: ${mov.destino}`;
    document.getElementById('flRetornoResumoKmSaida').textContent = `KM Saída: ${Number(mov.km_saida || 0).toLocaleString('pt-BR')} km (${flFormatarDataHora(mov.data_saida)})`;
    document.getElementById('flRetornoDataHora').value = getFlAgoraDatetimeLocal();
    document.getElementById('flRetornoKm').value = mov.km_saida || '';
    document.getElementById('flRetornoObs').value = '';
    document.getElementById('flRetornoPreviewKmRodado')?.classList.add('hidden');

    document.getElementById('modalFlRetorno').classList.remove('hidden');
};

window.confirmarRetornoFrotaLeve = async function() {
    const supa = getFlSupabase();
    if (!supa) return;

    const movId = document.getElementById('flRetornoMovId').value;
    const docId = document.getElementById('flRetornoDocId').value;
    const placa = document.getElementById('flRetornoPlaca').value;
    const filialIdRaw = document.getElementById('flRetornoFilialId').value;
    const kmSaida = parseFloat(document.getElementById('flRetornoKmSaidaVal').value || 0);
    const dataSaidaVal = document.getElementById('flRetornoDataSaidaVal').value;
    const dataHoraRetornoVal = document.getElementById('flRetornoDataHora').value;
    const kmRetorno = parseFloat(document.getElementById('flRetornoKm').value);
    const combRetorno = document.getElementById('flRetornoCombustivel').value;
    const obsRetorno = document.getElementById('flRetornoObs').value.trim();

    if (!dataHoraRetornoVal) {
        flToast('Informe o Horário de Chegada.', 'error');
        return;
    }

    const dtRetorno = new Date(dataHoraRetornoVal);
    if (isNaN(dtRetorno.getTime())) {
        flToast('Horário de Chegada inválido.', 'error');
        return;
    }

    if (dataSaidaVal) {
        const dtSaida = new Date(dataSaidaVal);
        if (!isNaN(dtSaida.getTime()) && dtRetorno < dtSaida) {
            flToast('O Horário de Chegada não pode ser anterior ao horário de saída.', 'error');
            return;
        }
    }

    if (isNaN(kmRetorno) || kmRetorno < kmSaida) {
        flToast('O KM de chegada deve ser maior ou igual ao KM de saída.', 'error');
        return;
    }

    const kmRodado = Number((kmRetorno - kmSaida).toFixed(1));
    const veic = window.__flVeiculos.find(v =>
        (docId && v.doc_id === String(docId)) ||
        v.placa === flNormalizarPlaca(placa)
    );
    const docIdFinal = docId || (veic ? veic.doc_id : null);
    const statusPosRetorno = (veic && veic.regime_uso === 'FIXO') ? 'EM_USO_FIXO' : 'DISPONIVEL';

    const btn = document.getElementById('btnConfirmarRetornoFL');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Finalizando...';
    }

    try {
        const { error: errMov } = await supa.from('frotas_leves_movimentacoes').update({
            km_retorno: kmRetorno,
            km_rodado: kmRodado,
            combustivel_retorno: combRetorno,
            data_retorno: dtRetorno.toISOString(),
            porteiro_retorno: getFlUsuarioLogado(),
            obs_retorno: obsRetorno,
            status: 'CONCLUIDO'
        }).eq('id', movId);
        if (errMov) throw errMov;

        if (docIdFinal) {
            const { error: errCfg } = await supa.from('frotas_leves_config').upsert([{
                frota_documento_id: docIdFinal,
                filial_id: filialIdRaw ? parseInt(filialIdRaw, 10) : getFlFilialAtiva(),
                placa,
                regime_uso: veic ? veic.regime_uso : 'COMPARTILHADO',
                motorista_fixo: veic ? (veic.motorista_fixo || null) : null,
                setor_responsavel: veic ? (veic.setor_responsavel || null) : null,
                km_atual: kmRetorno,
                status: statusPosRetorno,
                atualizado_em: new Date().toISOString()
            }], { onConflict: 'frota_documento_id' });
            if (errCfg) console.warn('[Frotas Leves] Aviso ao atualizar config no retorno:', errCfg);
        }

        fecharModalFl('modalFlRetorno');
        flToast(`Viagem finalizada! Rodado: ${kmRodado} km.`);
        await initFrotaLeves();
    } catch (e) {
        console.error(e);
        flToast('Erro ao finalizar viagem: ' + e.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-double"></i> Finalizar Viagem';
        }
    }
};

window.exportarHistoricoFrotaLeveExcel = function() {
    if (typeof XLSX === 'undefined') {
        flToast('Biblioteca XLSX não carregada.', 'error');
        return;
    }
    const dados = window.__flMovimentacoes.map(m => ({
        Placa: m.placa,
        Modelo: m.modelo,
        'Tipo Utilização': m.tipo_utilizacao,
        'Motorista Fixo': m.motorista_fixo || '-',
        'Condutor Atual': m.condutor_atual,
        Destino: m.destino,
        'Data Saída': flFormatarDataHora(m.data_saida),
        'Data Retorno': flFormatarDataHora(m.data_retorno),
        'KM Saída': m.km_saida,
        'KM Retorno': m.km_retorno || '',
        'KM Rodado': m.km_rodado || '',
        'Portaria Saída': m.porteiro_saida || '',
        'Portaria Retorno': m.porteiro_retorno || '',
        Status: m.status
    }));
    const ws = XLSX.utils.json_to_sheet(dados);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Diario_Bordo_Leves');
    XLSX.writeFile(wb, `Frotas_Leves_Diario_Bordo_${new Date().toISOString().slice(0, 10)}.xlsx`);
};