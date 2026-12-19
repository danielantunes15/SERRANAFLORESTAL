// ==================== modules/gestao_frotas/frotas_leves/frotas_leves_checklist.js ====================

(function () {
    const GRUPOS_CHECKLIST_FL = [
        {
            titulo: "1. Níveis e Fluidos",
            icone: "fas fa-oil-can",
            itens: [
                "Óleo lubrificante do(s) Motor(es)",
                "Refrigerante do(s) Radiador(es)",
                "Fluido da Direção Hidráulica",
                "Fluido da Embreagem",
                "Fluido do Freio"
            ]
        },
        {
            titulo: "2. Mecânica, Vazamentos e Sistemas",
            icone: "fas fa-cogs",
            itens: [
                "Motor (Carter, Juntas, Componentes)",
                "Sistema(s) de refrigeração",
                "Sistema(s) de combustível",
                "Bomba(s) hidraulica(s)",
                "Sistema de transmissão",
                "Cubos de Rodas / Diferenciais",
                "Sistema hidráulico (Mangueiras, etc)",
                "Sistema Freio (Mangueiras, etc)",
                "Motor(es) (ruídos e vibrações)",
                "Caixa de marchas/Transmissão",
                "Embreagem (desgaste, etc)",
                "Direção (folgas, etc)",
                "Freio serviço / estacionamento",
                "Motor de partida (Arranque)",
                "Alternador e Correia acionamento",
                "Radiador e ventoinha (sujeira, etc)",
                "Suspensão",
                "Engate e troca de marcha"
            ]
        },
        {
            titulo: "3. Lataria, Cabine e Conforto",
            icone: "fas fa-car",
            itens: [
                "Pintura / Lataria / Assoalho/ Parachoque",
                "Adesivos / Rótulos / Placas",
                "Fechaduras/Maçanetas/Trincos/Botões",
                "Painel/Acabamento das Portas e acentos",
                "Vidros/Limpadores/Retrovisores/esguinch",
                "Ar condicionado e ventilação interna",
                "Limpeza e organização"
            ]
        },
        {
            titulo: "4. Elétrica, Iluminação e Painel",
            icone: "fas fa-bolt",
            itens: [
                "Lanternas dianteiras e traseiras",
                "Luzes internas e Instrumentos do Painel",
                "Tacógrafo/Conta giro/ Velocimetro",
                "Buzina(s) / Sirene e Luz de ré",
                "Bateria(s) (fixação, contatos, etc)",
                "Faróis / Iluminação geral"
            ]
        },
        {
            titulo: "5. Segurança, Rodagem e Documentação",
            icone: "fas fa-shield-alt",
            itens: [
                "Macaco / Triângulo / Chave Roda",
                "Extintor(es) de incêndio",
                "Pneus (desgaste, corte, calibração)",
                "Rodas, porcas (fixação, trincas, etc)",
                "Documento do veiculo"
            ]
        }
    ];

    const IDB_NAME = 'sgc_frotas_leves_offline_db';
    const IDB_STORE = 'checklists_pendentes';

    window.__flChecklistsRealizados = [];
    let estadoItens = {};
    let assinando = false;
    let assinaturaTemTraco = false;
    let sincronizandoAgora = false;

    function getSupa() {
        if (window.supabaseClient && typeof window.supabaseClient.from === 'function') return window.supabaseClient;
        if (window._supabase && typeof window._supabase.from === 'function') return window._supabase;
        if (typeof supabase !== 'undefined' && supabase && typeof supabase.from === 'function') return supabase;
        if (typeof db !== 'undefined' && db) {
            if (db.supabase && typeof db.supabase.from === 'function') return db.supabase;
            if (db.client && typeof db.client.from === 'function') return db.client;
        }
        return null;
    }

    function toast(msg, tipo = 'success') {
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else if (typeof Swal !== 'undefined') Swal.fire({ icon: tipo === 'error' ? 'error' : (tipo === 'info' ? 'info' : 'success'), title: msg, toast: true, position: 'top-end', showConfirmButton: false, timer: 3200, background: '#1e293b', color: '#f8fafc' });
        else alert(msg);
    }

    function escaparHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function formatarDataHora(iso) {
        if (!iso) return '-';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function getAgoraDatetimeLocal() {
        const d = new Date();
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // ==================== FILA OFFLINE (INDEXEDDB) ====================
    function abrirIDB() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(IDB_NAME, 1);
            req.onupgradeneeded = (e) => {
                const database = e.target.result;
                if (!database.objectStoreNames.contains(IDB_STORE)) {
                    database.createObjectStore(IDB_STORE, { keyPath: 'local_id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function salvarNaFilaOffline(registro) {
        const database = await abrirIDB();
        return new Promise((resolve, reject) => {
            const tx = database.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(registro);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function listarFilaOffline() {
        try {
            const database = await abrirIDB();
            return new Promise((resolve, reject) => {
                const tx = database.transaction(IDB_STORE, 'readonly');
                const req = tx.objectStore(IDB_STORE).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
        } catch {
            return [];
        }
    }

    async function removerDaFilaOffline(localId) {
        const database = await abrirIDB();
        return new Promise((resolve, reject) => {
            const tx = database.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).delete(localId);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    // ==================== COMPRESSÃO E UPLOAD ====================
    function comprimirImagem(file, maxW = 1024, qualidade = 0.72) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
                URL.revokeObjectURL(url);
                let w = img.width, h = img.height;
                if (w > maxW) {
                    h = Math.round((h * maxW) / w);
                    w = maxW;
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                canvas.toBlob(blob => {
                    if (blob) resolve(blob);
                    else reject(new Error('Falha ao comprimir imagem.'));
                }, 'image/jpeg', qualidade);
            };
            img.onerror = () => reject(new Error('Imagem inválida.'));
            img.src = url;
        });
    }

    async function uploadArquivoStorage(blob, pasta, nomeBase) {
        const supa = getSupa();
        if (!supa) throw new Error('Supabase não disponível.');
        const caminho = `${pasta}/${Date.now()}_${nomeBase}`;
        const { error } = await supa.storage
            .from('frotas-leves-evidencias')
            .upload(caminho, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
        if (error) throw error;
        const { data } = supa.storage.from('frotas-leves-evidencias').getPublicUrl(caminho);
        return data?.publicUrl || null;
    }

    async function enviarRegistroParaNuvem(reg) {
        const supa = getSupa();
        if (!supa) throw new Error('Sem conexão com o servidor.');

        // 1. Upload das 3 fotos
        const urlsEv = [null, null, null];
        for (let i = 0; i < 3; i++) {
            if (reg.evidencias_blobs && reg.evidencias_blobs[i]) {
                urlsEv[i] = await uploadArquivoStorage(reg.evidencias_blobs[i], `evidencias/${reg.payload.placa}`, `ev0${i + 1}.jpg`);
            }
        }

        // 2. Upload da assinatura
        let assinaturaUrl = null;
        if (reg.assinatura_blob) {
            assinaturaUrl = await uploadArquivoStorage(reg.assinatura_blob, `assinaturas/${reg.payload.placa}`, 'assinatura.png');
        }

        // 3. Salva o Checklist
        const finalPayload = {
            ...reg.payload,
            evidencia_01: urlsEv[0],
            evidencia_02: urlsEv[1],
            evidencia_03: urlsEv[2],
            assinatura_url: assinaturaUrl
        };
        const { error: errChk } = await supa.from('frotas_leves_checklists').insert([finalPayload]);
        if (errChk) throw errChk;

        // 4. Se marcado "Iniciar Utilização / Saída", registra automaticamente na Portaria / Diário de Bordo
        if (reg.movimentacao_payload) {
            const { error: errMov } = await supa.from('frotas_leves_movimentacoes').insert([reg.movimentacao_payload]);
            if (errMov) throw errMov;
        }

        if (reg.config_payload) {
            const { error: errCfg } = await supa
                .from('frotas_leves_config')
                .upsert([reg.config_payload], { onConflict: 'frota_documento_id' });
            if (errCfg) throw errCfg;
        }
    }

    window.sincronizarChecklistsOfflineFL = async function (silencioso = false) {
        if (sincronizandoAgora || !navigator.onLine) return;
        const pendentes = await listarFilaOffline();
        atualizarBadgeOfflineUI(pendentes.length);
        if (pendentes.length === 0) {
            if (!silencioso) toast('Nenhum checklist offline pendente.', 'info');
            return;
        }

        sincronizandoAgora = true;
        let enviados = 0;
        try {
            for (const reg of pendentes) {
                try {
                    await enviarRegistroParaNuvem(reg);
                    await removerDaFilaOffline(reg.local_id);
                    enviados++;
                } catch (e) {
                    console.warn('[Checklist Offline] Falha ao sincronizar item:', e);
                }
            }
            const restantes = await listarFilaOffline();
            atualizarBadgeOfflineUI(restantes.length);
            if (enviados > 0) {
                toast(`${enviados} checklist(s) offline sincronizado(s)!`);
                if (typeof window.initFrotaLeves === 'function') window.initFrotaLeves();
            } else if (!silencioso) {
                toast('Ainda não foi possível sincronizar. Verifique a conexão.', 'error');
            }
        } finally {
            sincronizandoAgora = false;
        }
    };

    function atualizarBadgeOfflineUI(qtd) {
        const bar = document.getElementById('flChkOfflineBar');
        const txt = document.getElementById('flChkOfflineCount');
        if (!bar || !txt) return;
        if (qtd > 0) {
            txt.textContent = qtd;
            bar.classList.remove('hidden');
        } else {
            bar.classList.add('hidden');
        }
    }

    window.addEventListener('online', () => {
        window.sincronizarChecklistsOfflineFL(true);
    });

    // ==================== ABA 4: LISTAGEM DE CHECKLISTS REALIZADOS ====================
    window.carregarChecklistsRealizadosFL = async function () {
        const supa = getSupa();
        const filialId = window.currentUser?.filial_id || null;
        let listaNuvem = [];

        if (supa) {
            try {
                let q = supa.from('frotas_leves_checklists').select('*').order('data_hora', { ascending: false }).limit(200);
                if (filialId) q = q.eq('filial_id', filialId);
                const { data, error } = await q;
                if (!error && data) listaNuvem = data;
            } catch (e) {
                console.warn('[Checklist FL] Erro ao carregar histórico:', e);
            }
        }

        const pendentesOffline = (await listarFilaOffline()).map(p => ({
            ...p.payload,
            id: p.local_id,
            _offline: true
        }));

        window.__flChecklistsRealizados = [...pendentesOffline, ...listaNuvem];
        window.renderizarListaChecklistsFL();
    };

    window.renderizarListaChecklistsFL = function () {
        const container = document.getElementById('flListaChecklistsRealizados');
        if (!container) return;

        const busca = (document.getElementById('flBuscaChecklists')?.value || '').toLowerCase().trim();
        const filtro = document.getElementById('flFiltroChkStatus')?.value || '';

        const lista = (window.__flChecklistsRealizados || []).filter(c => {
            if (filtro === 'COM_AVARIA' && !(Number(c.total_nok || 0) > 0)) return false;
            if (filtro === 'TUDO_OK' && Number(c.total_nok || 0) > 0) return false;
            if (!busca) return true;
            return (
                (c.placa || '').toLowerCase().includes(busca) ||
                (c.motorista || '').toLowerCase().includes(busca) ||
                (c.observacoes || '').toLowerCase().includes(busca)
            );
        });

        if (lista.length === 0) {
            container.innerHTML = `
                <div class="bg-slate-800/60 border border-slate-700/70 rounded-xl p-8 text-center text-slate-400">
                    <i class="fas fa-clipboard-check text-3xl text-sky-500/50 mb-2"></i>
                    <p class="font-semibold text-slate-300">Nenhum checklist encontrado.</p>
                </div>`;
            return;
        }

        container.innerHTML = lista.map(c => {
            const temAvaria = Number(c.total_nok || 0) > 0;
            const thumb = c.evidencia_01
                ? `<img src="${c.evidencia_01}" class="w-14 h-14 rounded-lg object-cover border border-slate-700 shrink-0" />`
                : `<div class="w-14 h-14 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-500 shrink-0"><i class="fas fa-car-side text-lg"></i></div>`;

            return `
            <div onclick="abrirDetalheChecklistFL('${c.id}')" class="bg-slate-800/80 hover:bg-slate-800 border ${temAvaria ? 'border-rose-500/40' : 'border-slate-700/80'} rounded-xl p-3.5 flex items-center justify-between gap-3 cursor-pointer transition">
                <div class="flex items-center gap-3.5 min-w-0">
                    ${thumb}
                    <div class="min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-base font-extrabold text-white">${c.placa}</span>
                            ${c._offline ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">OFFLINE</span>` : ''}
                            ${temAvaria
                                ? `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-500/20 text-rose-300">${c.total_nok} Não Conforme</span>`
                                : `<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-300">Conforme</span>`}
                        </div>
                        <div class="text-xs text-slate-300 truncate mt-0.5">${c.motorista || '-'}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">${formatarDataHora(c.data_hora)}</div>
                    </div>
                </div>
                <div class="text-right shrink-0 space-y-1">
                    <div class="text-sm font-mono font-bold text-slate-200">${Number(c.km_inicial || 0).toLocaleString('pt-BR')} km</div>
                    <div class="text-xs text-sky-400 font-semibold"><i class="fas fa-eye mr-1"></i>Ver / PDF</div>
                </div>
            </div>`;
        }).join('');
    };

    // ==================== TELA DE DETALHES + IMPRESSÃO / PDF ====================
    window.abrirDetalheChecklistFL = function (id) {
        const c = (window.__flChecklistsRealizados || []).find(x => String(x.id) === String(id));
        if (!c) return;

        const container = document.getElementById('flTelaDetalheChecklist');
        const principal = document.getElementById('flTelaPrincipal');
        if (!container || !principal) return;

        const itensObj = c.itens_checklist || {};
        const listaItensHtml = Object.entries(itensObj).map(([nome, st]) => {
            const cor = st === 'NÃO CONFORME' ? 'text-rose-400 font-bold' : (st === 'N/A' ? 'text-slate-400' : 'text-emerald-400 font-semibold');
            return `
                <div class="p-3 bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-800">
                    <span class="text-sm text-slate-200">${escaparHtml(nome)}</span>
                    <span class="text-xs uppercase ${cor}">${escaparHtml(st)}</span>
                </div>`;
        }).join('');

        const fotos = [c.evidencia_01, c.evidencia_02, c.evidencia_03].filter(Boolean);
        const fotosHtml = fotos.length > 0
            ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">${fotos.map((url, i) => `
                <a href="${url}" target="_blank" class="block rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                    <img src="${url}" class="w-full h-44 object-cover" />
                    <div class="p-2 text-xs text-center text-slate-400">Evidência 0${i + 1}</div>
                </a>`).join('')}</div>`
            : `<p class="text-xs text-slate-400">Nenhuma foto anexada.</p>`;

        const locHtml = c.localizacao && c.localizacao.includes(',')
            ? `<div class="space-y-1">
                    <div class="text-sm text-white font-mono">${escaparHtml(c.localizacao)}</div>
                    <a href="https://maps.google.com/?q=${encodeURIComponent(c.localizacao)}" target="_blank" class="inline-flex items-center gap-1.5 text-xs text-sky-400 underline">
                        <i class="fas fa-map-marked-alt"></i> Abrir localização no Google Maps
                    </a>
               </div>`
            : `<div class="text-sm text-white">${escaparHtml(c.localizacao || 'Não informada')}</div>`;

        container.innerHTML = `
        <div class="max-w-4xl mx-auto space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3 bg-slate-800/80 border border-slate-700 rounded-xl p-4">
                <div class="flex items-center gap-3">
                    <button type="button" onclick="fecharDetalheChecklistFL()" class="px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold cursor-pointer">
                        <i class="fas fa-arrow-left mr-1"></i> Voltar
                    </button>
                    <div>
                        <h2 class="text-lg font-bold text-white">Checklist — ${c.placa}</h2>
                        <div class="text-xs text-slate-400">${formatarDataHora(c.data_hora)}</div>
                    </div>
                </div>
                <button type="button" onclick="imprimirChecklistFL('${c.id}')" class="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold flex items-center gap-2 cursor-pointer">
                    <i class="fas fa-print"></i> Imprimir / Salvar PDF
                </button>
            </div>

            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-800/80 p-4 rounded-xl border border-slate-700">
                <div><span class="text-[11px] uppercase text-slate-400 block">Veículo</span><strong class="text-white">${c.placa}</strong></div>
                <div><span class="text-[11px] uppercase text-slate-400 block">KM Inicial</span><strong class="text-white">${Number(c.km_inicial || 0).toLocaleString('pt-BR')} km</strong></div>
                <div><span class="text-[11px] uppercase text-slate-400 block">Motorista</span><strong class="text-emerald-400">${escaparHtml(c.motorista)}</strong></div>
                <div><span class="text-[11px] uppercase text-slate-400 block">Resultado</span><strong class="${c.total_nok > 0 ? 'text-rose-400' : 'text-emerald-400'}">${c.total_ok || 0} OK / ${c.total_nok || 0} N/C</strong></div>
            </div>

            <div class="bg-slate-800/80 rounded-xl border border-slate-700 overflow-hidden">
                <div class="px-4 py-3 bg-slate-800 border-b border-slate-700 text-xs font-bold uppercase text-emerald-400">Itens Verificados</div>
                <div class="grid grid-cols-1 md:grid-cols-2">${listaItensHtml}</div>
            </div>

            <div class="bg-slate-800/80 p-4 rounded-xl border border-slate-700 space-y-1">
                <span class="text-xs font-bold uppercase text-slate-400 block">Observações</span>
                <p class="text-sm text-white">${escaparHtml(c.observacoes || 'Sem observações.')}</p>
            </div>

            <div class="bg-slate-800/80 p-4 rounded-xl border border-slate-700 space-y-3">
                <span class="text-xs font-bold uppercase text-slate-400 block">Evidências Fotográficas</span>
                ${fotosHtml}
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="bg-slate-800/80 p-4 rounded-xl border border-slate-700 space-y-2">
                    <span class="text-xs font-bold uppercase text-slate-400 block">Localização</span>
                    ${locHtml}
                </div>
                <div class="bg-slate-800/80 p-4 rounded-xl border border-slate-700 space-y-2">
                    <span class="text-xs font-bold uppercase text-slate-400 block">Assinatura do Motorista</span>
                    ${c.assinatura_url
                        ? `<img src="${c.assinatura_url}" class="h-28 bg-white rounded-lg p-2 object-contain" />`
                        : `<span class="text-xs text-slate-400">Sem assinatura registrada.</span>`}
                </div>
            </div>
        </div>`;

        principal.classList.add('hidden');
        container.classList.remove('hidden');
        const mainContent = document.getElementById('conteudo-principal');
        if (mainContent) mainContent.scrollTop = 0;
    };

    window.fecharDetalheChecklistFL = function () {
        document.getElementById('flTelaDetalheChecklist')?.classList.add('hidden');
        document.getElementById('flTelaPrincipal')?.classList.remove('hidden');
    };

    window.imprimirChecklistFL = function (id) {
        const c = (window.__flChecklistsRealizados || []).find(x => String(x.id) === String(id));
        if (!c) return;

        const itensRows = Object.entries(c.itens_checklist || {}).map(([k, v]) => `
            <tr>
                <td style="border:1px solid #cbd5e1;padding:5px 8px;font-size:12px;">${escaparHtml(k)}</td>
                <td style="border:1px solid #cbd5e1;padding:5px 8px;font-size:12px;font-weight:bold;text-align:center;color:${v === 'NÃO CONFORME' ? '#dc2626' : '#15803d'};">${escaparHtml(v)}</td>
            </tr>`).join('');

        const fotosHtml = [c.evidencia_01, c.evidencia_02, c.evidencia_03].filter(Boolean).map((url, i) => `
            <div style="display:inline-block;width:30%;margin-right:2%;text-align:center;">
                <img src="${url}" style="width:100%;max-height:150px;object-fit:cover;border:1px solid #ccc;border-radius:4px;" />
                <div style="font-size:11px;color:#475569;">Evidência 0${i + 1}</div>
            </div>`).join('');

        const win = window.open('', '_blank', 'width=900,height=750');
        win.document.write(`
            <html>
            <head>
                <title>Checklist ${c.placa} - Serranalog Florestal</title>
                <style>body{font-family:Arial,sans-serif;padding:20px;color:#0f172a;} table{width:100%;border-collapse:collapse;margin-top:12px;}</style>
            </head>
            <body>
                <h2 style="margin:0 0 4px 0;">Serranalog Florestal — Checklist de Veículo (Frota Leve)</h2>
                <p style="margin:0 0 14px 0;font-size:12px;color:#475569;">Data/Hora: ${formatarDataHora(c.data_hora)} | Placa: <strong>${c.placa}</strong> | KM Inicial: <strong>${c.km_inicial}</strong> | Motorista: <strong>${escaparHtml(c.motorista)}</strong></p>
                <p style="font-size:12px;margin:0 0 10px 0;"><strong>Localização:</strong> ${escaparHtml(c.localizacao || '-')}</p>
                <table>
                    <thead><tr style="background:#f1f5f9;"><th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Item Verificado</th><th style="border:1px solid #cbd5e1;padding:6px;width:150px;">Situação</th></tr></thead>
                    <tbody>${itensRows}</tbody>
                </table>
                <div style="margin-top:14px;font-size:12px;"><strong>Observações:</strong> ${escaparHtml(c.observacoes || 'Nenhuma.')}</div>
                ${fotosHtml ? `<div style="margin-top:16px;">${fotosHtml}</div>` : ''}
                <div style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:12px;">
                    <div style="font-size:12px;font-weight:bold;margin-bottom:6px;">Assinatura do Motorista (${escaparHtml(c.motorista)}):</div>
                    ${c.assinatura_url ? `<img src="${c.assinatura_url}" style="height:80px;border:1px solid #e2e8f0;padding:4px;" />` : '<span>-</span>'}
                </div>
                <script>window.onload = function(){ window.print(); };<\/script>
            </body>
            </html>
        `);
        win.document.close();
    };

    // ==================== RENDERIZAÇÃO DA SUBTELA DE PREENCHIMENTO ====================
    function montarTelaChecklist() {
        const container = document.getElementById('flTelaChecklist');
        if (!container) return;

        container.innerHTML = `
        <div class="max-w-5xl mx-auto space-y-5">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 md:p-5">
                <div class="flex items-center gap-3">
                    <button type="button" onclick="fecharModalChecklistFL()" class="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-sm font-bold flex items-center gap-2 transition cursor-pointer">
                        <i class="fas fa-arrow-left"></i> Voltar
                    </button>
                    <div>
                        <h2 class="text-lg md:text-xl font-bold text-white leading-tight flex items-center gap-2">
                            <i class="fas fa-clipboard-check text-sky-400"></i> Checklist de Veículo
                        </h2>
                        <span id="flChkStatusRede" class="text-xs font-semibold text-emerald-400"></span>
                    </div>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" id="flChkOfflineBar" onclick="sincronizarChecklistsOfflineFL(false)" class="hidden px-3.5 py-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer">
                        <i class="fas fa-cloud-upload-alt mr-1"></i> Enviar Pendentes (<span id="flChkOfflineCount">0</span>)
                    </button>
                </div>
            </div>

            <!-- 1. Veículo, Data/Hora e KM Inicial -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80">
                <div>
                    <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">Veículo *</label>
                    <select id="flChkVeiculo" onchange="aoTrocarVeiculoChecklistFL()" class="w-full px-3.5 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-base font-semibold"></select>
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">Data / Hora</label>
                    <input type="text" id="flChkDataHora" readonly class="w-full px-3.5 py-3 rounded-xl bg-slate-900/60 border border-slate-700/60 text-slate-300 text-sm">
                </div>
                <div>
                    <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">KM Inicial *</label>
                    <input type="number" inputmode="decimal" step="0.1" id="flChkKm" placeholder="0" class="w-full px-3.5 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-base font-bold">
                </div>
            </div>

            <!-- 2. Opção de Saída / Horário de Início Automático -->
            <div class="bg-emerald-950/30 border border-emerald-500/35 rounded-xl p-4 md:p-5 space-y-3.5">
                <label class="flex items-center gap-3 cursor-pointer select-none">
                    <input type="checkbox" id="flChkIniciarUso" checked onchange="toggleCamposSaidaChecklistFL()" class="w-5 h-5 accent-emerald-500 rounded cursor-pointer">
                    <div>
                        <span class="text-sm font-bold text-emerald-300 block">Iniciar utilização do veículo agora (Registrar Saída)</span>
                        <span class="text-xs text-slate-400">Coloca o carro automaticamente como "Em Circulação" com horário de início e libera o botão de registrar horário fim ao retornar.</span>
                    </div>
                </label>

                <div id="flChkCamposSaida" class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                    <div>
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Horário de Início *</label>
                        <input type="datetime-local" id="flChkHoraInicio" class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm font-semibold">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Destino / Atividade *</label>
                        <input type="text" id="flChkDestino" placeholder="Ex: Fazenda X, Base, Rota..." class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm">
                    </div>
                    <div>
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Combustível na Saída</label>
                        <select id="flChkCombustivel" class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm">
                            <option value="Cheio">Cheio (4/4)</option>
                            <option value="3/4">3/4</option>
                            <option value="Meio Tanque">Meio Tanque (2/4)</option>
                            <option value="1/4">1/4</option>
                            <option value="Reserva">Reserva</option>
                        </select>
                    </div>
                </div>
            </div>

            <!-- Contadores -->
            <div class="flex flex-wrap items-center justify-between gap-3 bg-slate-800/60 px-4 py-3 rounded-xl border border-slate-700/70 text-xs font-bold">
                <div class="flex flex-wrap gap-5">
                    <span class="text-emerald-400">CONFORME: <strong id="flChkCountOk">41</strong></span>
                    <span class="text-rose-400">NÃO CONFORME: <strong id="flChkCountNok">0</strong></span>
                    <span class="text-slate-400">N/A: <strong id="flChkCountNa">0</strong></span>
                </div>
                <span class="text-slate-400 font-normal">Toque para alterar o status de cada item</span>
            </div>

            <!-- 3. Itens do Checklist -->
            <div id="flChkContainerGrupos" class="space-y-4"></div>

            <!-- 4. Observações -->
            <div class="bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80 space-y-2">
                <label class="block text-xs font-bold uppercase tracking-wider text-slate-400">Observações</label>
                <textarea id="flChkObs" rows="3" placeholder="Descreva avarias, barulhos ou pendências encontradas..." class="w-full px-3.5 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm"></textarea>
            </div>

            <!-- 5. Evidências 01, 02, 03 -->
            <div class="bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80 space-y-3">
                <label class="block text-xs font-bold uppercase tracking-wider text-slate-400">
                    <i class="fas fa-camera text-sky-400 mr-1"></i> Evidências (Fotos)
                </label>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    ${[1, 2, 3].map(n => `
                        <label class="relative flex flex-col items-center justify-center h-36 rounded-xl bg-slate-900 border border-dashed border-slate-600 hover:border-sky-400 cursor-pointer overflow-hidden">
                            <img id="flChkPrev0${n}" class="hidden w-full h-full object-cover" />
                            <div id="flChkPlaceholder0${n}" class="text-center p-2">
                                <i class="fas fa-camera text-2xl text-slate-400"></i>
                                <span class="block text-xs text-slate-400 mt-1.5 font-semibold">Evidência 0${n}</span>
                            </div>
                            <input type="file" id="flChkEv0${n}" accept="image/*" capture="environment" onchange="previewFotoChecklistFL(${n})" class="hidden">
                        </label>
                    `).join('')}
                </div>
            </div>

            <!-- 6. Motorista (RH) + 7. Localização (Antes da Assinatura) -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80 space-y-2 relative">
                    <label class="block text-xs font-bold uppercase tracking-wider text-slate-400">Motorista (Lista do RH) *</label>
                    <div class="relative">
                        <i class="fas fa-search absolute left-3.5 top-3.5 text-slate-400 text-sm"></i>
                        <input type="text" id="flChkMotorista" autocomplete="off" onfocus="abrirListaMotoristasFL()" oninput="filtrarListaMotoristasFL()" placeholder="Pesquisar colaborador do RH..." class="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm font-semibold">
                        <button type="button" onclick="limparMotoristaChecklistFL()" class="absolute right-3 top-3 text-slate-400 hover:text-white cursor-pointer" title="Limpar">
                            <i class="fas fa-times-circle text-lg"></i>
                        </button>
                    </div>
                    <div id="flChkDropdownMotoristas" class="hidden max-h-52 overflow-y-auto bg-slate-950 border border-slate-700 rounded-xl divide-y divide-slate-800 shadow-xl"></div>
                </div>

                <div class="bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80 space-y-2">
                    <div class="flex items-center justify-between">
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-400">
                            <i class="fas fa-map-marker-alt text-emerald-400 mr-1"></i> Localização Atual
                        </label>
                        <button type="button" onclick="capturarGPSChecklistFL(false)" class="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer">
                            <i class="fas fa-crosshairs mr-1"></i> Atualizar GPS
                        </button>
                    </div>
                    <input type="text" id="flChkLocalizacao" placeholder="Capturando GPS do celular..." class="w-full px-3.5 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm">
                    <div id="flChkMapaLink" class="hidden text-xs"></div>
                </div>
            </div>

            <!-- 8. Assinatura -->
            <div class="bg-slate-800/80 p-4 md:p-5 rounded-xl border border-slate-700/80 space-y-2">
                <div class="flex items-center justify-between">
                    <label class="text-xs font-bold uppercase tracking-wider text-slate-400">
                        <i class="fas fa-signature text-emerald-400 mr-1"></i> Assinatura *
                    </label>
                    <button type="button" onclick="limparAssinaturaChecklistFL()" class="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-400 text-xs font-bold cursor-pointer">
                        <i class="fas fa-eraser mr-1"></i> Limpar Assinatura
                    </button>
                </div>
                <canvas id="flChkCanvasAssinatura" width="900" height="200" class="w-full h-44 bg-white rounded-xl touch-none cursor-crosshair"></canvas>
            </div>

            <!-- Botões Finais -->
            <div class="flex flex-col sm:flex-row justify-end gap-3 pt-2 pb-8">
                <button type="button" onclick="fecharModalChecklistFL()" class="px-6 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold text-slate-300 cursor-pointer">
                    Cancelar e Voltar
                </button>
                <button type="button" id="btnSalvarChecklistFL" onclick="salvarChecklistFL()" class="px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-base font-extrabold text-white cursor-pointer">
                    <i class="fas fa-save mr-1.5"></i> Salvar Checklist e Iniciar Uso
                </button>
            </div>
        </div>`;

        inicializarCanvasAssinatura();
    }

    window.toggleCamposSaidaChecklistFL = function () {
        const marcado = document.getElementById('flChkIniciarUso')?.checked;
        const box = document.getElementById('flChkCamposSaida');
        const btn = document.getElementById('btnSalvarChecklistFL');
        if (box) box.classList.toggle('hidden', !marcado);
        if (btn) {
            btn.innerHTML = marcado
                ? '<i class="fas fa-save mr-1.5"></i> Salvar Checklist e Iniciar Uso'
                : '<i class="fas fa-save mr-1.5"></i> Salvar Apenas Checklist';
        }
    };

    function inicializarCanvasAssinatura() {
        const canvas = document.getElementById('flChkCanvasAssinatura');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const touch = e.touches ? e.touches[0] : e;
            return {
                x: (touch.clientX - rect.left) * (canvas.width / rect.width),
                y: (touch.clientY - rect.top) * (canvas.height / rect.height)
            };
        };

        const start = (e) => {
            e.preventDefault();
            assinando = true;
            assinaturaTemTraco = true;
            const p = getPos(e);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
        };
        const move = (e) => {
            if (!assinando) return;
            e.preventDefault();
            const p = getPos(e);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        };
        const stop = () => { assinando = false; };

        canvas.addEventListener('mousedown', start);
        canvas.addEventListener('mousemove', move);
        window.addEventListener('mouseup', stop);
        canvas.addEventListener('touchstart', start, { passive: false });
        canvas.addEventListener('touchmove', move, { passive: false });
        canvas.addEventListener('touchend', stop);
    }

    window.limparAssinaturaChecklistFL = function () {
        const canvas = document.getElementById('flChkCanvasAssinatura');
        if (!canvas) return;
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        assinaturaTemTraco = false;
    };

    window.abrirListaMotoristasFL = function () {
        filtrarListaMotoristasFL();
        document.getElementById('flChkDropdownMotoristas')?.classList.remove('hidden');
    };

    window.limparMotoristaChecklistFL = function () {
        const inp = document.getElementById('flChkMotorista');
        if (inp) { inp.value = ''; inp.focus(); }
        abrirListaMotoristasFL();
    };

    window.filtrarListaMotoristasFL = function () {
        const dd = document.getElementById('flChkDropdownMotoristas');
        const termo = (document.getElementById('flChkMotorista')?.value || '').toLowerCase().trim();
        if (!dd) return;

        const lista = (window.__flColaboradores || []).filter(c =>
            !termo ||
            (c.nome || '').toLowerCase().includes(termo) ||
            (c.funcao || '').toLowerCase().includes(termo)
        ).slice(0, 40);

        if (lista.length === 0) {
            dd.innerHTML = `<div class="p-3 text-xs text-slate-400">Nenhum colaborador encontrado na lista do RH.</div>`;
            return;
        }

        dd.innerHTML = lista.map(c => {
            const nomeSafe = escaparHtml(c.nome);
            const funcaoSafe = escaparHtml(c.funcao || '');
            return `
                <button type="button" onclick="selecionarMotoristaFL('${nomeSafe.replace(/'/g, "\\'")}')" class="w-full text-left px-3.5 py-3 hover:bg-slate-800 flex flex-col cursor-pointer">
                    <span class="text-sm font-semibold text-white">${nomeSafe}</span>
                    ${funcaoSafe ? `<span class="text-[11px] text-slate-400">${funcaoSafe}</span>` : ''}
                </button>`;
        }).join('');
    };

    window.selecionarMotoristaFL = function (nome) {
        document.getElementById('flChkMotorista').value = nome;
        document.getElementById('flChkDropdownMotoristas')?.classList.add('hidden');

        // Se ainda não escolheu o veículo, seleciona automaticamente o carro fixo desse motorista (se existir)
        const sel = document.getElementById('flChkVeiculo');
        if (sel && !sel.value) {
            const carroFixo = (window.__flVeiculos || []).find(v =>
                v.regime_uso === 'FIXO' &&
                (v.motorista_fixo || '').trim().toLowerCase() === nome.trim().toLowerCase()
            );
            if (carroFixo) {
                sel.value = carroFixo.doc_id;
                aoTrocarVeiculoChecklistFL();
                toast(`Veículo fixo ${carroFixo.placa} selecionado automaticamente!`, 'info');
            }
        }
    };

    window.previewFotoChecklistFL = function (num) {
        const input = document.getElementById(`flChkEv0${num}`);
        const img = document.getElementById(`flChkPrev0${num}`);
        const ph = document.getElementById(`flChkPlaceholder0${num}`);
        if (!input?.files?.[0] || !img || !ph) return;
        img.src = URL.createObjectURL(input.files[0]);
        img.classList.remove('hidden');
        ph.classList.add('hidden');
    };

    function renderizarGruposChecklist() {
        const container = document.getElementById('flChkContainerGrupos');
        if (!container) return;

        container.innerHTML = GRUPOS_CHECKLIST_FL.map(grupo => `
            <div class="bg-slate-800/80 border border-slate-700/80 rounded-xl overflow-hidden">
                <div class="px-4 py-3 bg-slate-800 border-b border-slate-700 font-bold text-xs uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                    <i class="${grupo.icone}"></i> ${grupo.titulo}
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-slate-700/40">
                    ${grupo.itens.map(item => {
                        const val = estadoItens[item] || 'CONFORME';
                        const itemEsc = item.replace(/'/g, "\\'");
                        return `
                        <div class="p-4 bg-slate-900/70 space-y-2.5">
                            <div class="text-sm font-medium text-slate-100">${item}</div>
                            <div class="grid grid-cols-3 gap-2">
                                <button type="button" onclick="definirStatusItemFL('${itemEsc}', 'CONFORME')" class="py-2.5 rounded-lg text-xs font-bold cursor-pointer transition ${val === 'CONFORME' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-800 text-slate-400 border border-slate-700'}">CONFORME</button>
                                <button type="button" onclick="definirStatusItemFL('${itemEsc}', 'NÃO CONFORME')" class="py-2.5 rounded-lg text-xs font-bold cursor-pointer transition ${val === 'NÃO CONFORME' ? 'bg-rose-600 text-white shadow' : 'bg-slate-800 text-slate-400 border border-slate-700'}">NÃO CONFORME</button>
                                <button type="button" onclick="definirStatusItemFL('${itemEsc}', 'N/A')" class="py-2.5 rounded-lg text-xs font-bold cursor-pointer transition ${val === 'N/A' ? 'bg-slate-600 text-white shadow' : 'bg-slate-800 text-slate-400 border border-slate-700'}">N/A</button>
                            </div>
                        </div>`;
                    }).join('')}
                </div>
            </div>
        `).join('');

        atualizarContadoresChecklist();
    }

    function atualizarContadoresChecklist() {
        const vals = Object.values(estadoItens);
        document.getElementById('flChkCountOk').textContent = vals.filter(v => v === 'CONFORME').length;
        document.getElementById('flChkCountNok').textContent = vals.filter(v => v === 'NÃO CONFORME').length;
        document.getElementById('flChkCountNa').textContent = vals.filter(v => v === 'N/A').length;
    }

    window.definirStatusItemFL = function (item, status) {
        estadoItens[item] = status;
        renderizarGruposChecklist();
    };

    window.capturarGPSChecklistFL = function (silencioso = false) {
        const inp = document.getElementById('flChkLocalizacao');
        const mapaLink = document.getElementById('flChkMapaLink');
        if (!navigator.geolocation) {
            if (!silencioso) toast('GPS não suportado neste aparelho.', 'error');
            return;
        }
        if (inp && !inp.value) inp.placeholder = 'Obtendo coordenadas GPS...';
        navigator.geolocation.getCurrentPosition(
            pos => {
                const lat = pos.coords.latitude.toFixed(6);
                const lng = pos.coords.longitude.toFixed(6);
                if (inp) inp.value = `${lat}, ${lng}`;
                if (mapaLink) {
                    mapaLink.innerHTML = `<a href="https://maps.google.com/?q=${lat},${lng}" target="_blank" class="text-sky-400 underline"><i class="fas fa-external-link-alt mr-1"></i>Ver ponto capturado no mapa</a>`;
                    mapaLink.classList.remove('hidden');
                }
                if (!silencioso) toast('Localização atual capturada!');
            },
            () => {
                if (inp) inp.placeholder = 'Digite a localização (ex: Base Itabatã)';
                if (!silencioso) toast('Não foi possível obter o GPS. Verifique a permissão ou digite.', 'error');
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    };

    window.abrirModalChecklistFL = async function (docIdPre = null) {
        const telaPrincipal = document.getElementById('flTelaPrincipal');
        const telaChecklist = document.getElementById('flTelaChecklist');
        if (!telaPrincipal || !telaChecklist) return;

        const veiculos = window.__flVeiculos || [];
        if (veiculos.length === 0) return toast('Nenhum veículo leve carregado.', 'error');

        montarTelaChecklist();

        const sel = document.getElementById('flChkVeiculo');
        sel.innerHTML = `<option value="">Selecione o veículo...</option>` + veiculos.map(v =>
            `<option value="${v.doc_id}">${v.placa} — ${v.modelo} ${v.regime_uso === 'FIXO' ? `(Fixo: ${v.motorista_fixo})` : ''}</option>`
        ).join('');

        document.getElementById('flChkDataHora').value = new Date().toLocaleString('pt-BR');
        document.getElementById('flChkHoraInicio').value = getAgoraDatetimeLocal();
        limparAssinaturaChecklistFL();

        const statusRede = document.getElementById('flChkStatusRede');
        if (statusRede) {
            statusRede.innerHTML = navigator.onLine
                ? '<i class="fas fa-wifi mr-1"></i>Online'
                : '<i class="fas fa-plane mr-1 text-amber-400"></i><span class="text-amber-400">Modo Offline (salva no aparelho)</span>';
        }

        estadoItens = {};
        GRUPOS_CHECKLIST_FL.forEach(g => g.itens.forEach(item => { estadoItens[item] = 'CONFORME'; }));
        renderizarGruposChecklist();

        if (docIdPre) {
            sel.value = String(docIdPre);
            aoTrocarVeiculoChecklistFL();
        }

        const pendentes = await listarFilaOffline();
        atualizarBadgeOfflineUI(pendentes.length);

        telaPrincipal.classList.add('hidden');
        document.getElementById('flTelaDetalheChecklist')?.classList.add('hidden');
        telaChecklist.classList.remove('hidden');

        const mainContent = document.getElementById('conteudo-principal');
        if (mainContent) mainContent.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'smooth' });

        capturarGPSChecklistFL(true);
    };

    window.aoTrocarVeiculoChecklistFL = function () {
        const docId = document.getElementById('flChkVeiculo').value;
        const v = (window.__flVeiculos || []).find(x => x.doc_id === String(docId));
        if (!v) return;
        document.getElementById('flChkKm').value = v.km_atual || 0;
        if (v.motorista_fixo && !document.getElementById('flChkMotorista').value) {
            document.getElementById('flChkMotorista').value = v.motorista_fixo;
        }
    };

    window.fecharModalChecklistFL = function () {
        document.getElementById('flTelaChecklist')?.classList.add('hidden');
        document.getElementById('flTelaPrincipal')?.classList.remove('hidden');
        const mainContent = document.getElementById('conteudo-principal');
        if (mainContent) mainContent.scrollTop = 0;
    };

    window.salvarChecklistFL = async function () {
        const docId = document.getElementById('flChkVeiculo').value;
        const veic = (window.__flVeiculos || []).find(v => v.doc_id === String(docId));
        const motorista = document.getElementById('flChkMotorista').value.trim();
        const km = parseFloat(document.getElementById('flChkKm').value);
        const localizacao = document.getElementById('flChkLocalizacao').value.trim();
        const observacoes = document.getElementById('flChkObs').value.trim();

        const iniciarUso = document.getElementById('flChkIniciarUso')?.checked;
        const horaInicioVal = document.getElementById('flChkHoraInicio')?.value;
        const destino = (document.getElementById('flChkDestino')?.value || '').trim();
        const combustivel = document.getElementById('flChkCombustivel')?.value || 'Cheio';

        if (!veic || !motorista || isNaN(km)) {
            return toast('Preencha Veículo, KM Inicial e Motorista.', 'error');
        }
        if (iniciarUso && !destino) {
            return toast('Informe o Destino / Atividade para iniciar a utilização do veículo.', 'error');
        }
        if (!assinaturaTemTraco) {
            return toast('A assinatura é obrigatória.', 'error');
        }

        const btn = document.getElementById('btnSalvarChecklistFL');
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i> Salvando...';

        try {
            const evidenciasBlobs = [null, null, null];
            for (let i = 1; i <= 3; i++) {
                const file = document.getElementById(`flChkEv0${i}`)?.files?.[0];
                if (file) evidenciasBlobs[i - 1] = await comprimirImagem(file);
            }

            const canvas = document.getElementById('flChkCanvasAssinatura');
            const assBlob = await new Promise(res => canvas.toBlob(res, 'image/png'));

            const vals = Object.values(estadoItens);
            const filialId = veic.filial_id || (window.currentUser?.filial_id || null);
            const usuarioAtual = window.currentUser?.nome || window.currentUser?.username || 'Sistema';
            const dataSaidaIso = horaInicioVal ? new Date(horaInicioVal).toISOString() : new Date().toISOString();

            const payload = {
                filial_id: filialId,
                frota_documento_id: veic.doc_id,
                placa: veic.placa,
                veiculo_modelo: veic.modelo,
                data_hora: new Date().toISOString(),
                localizacao: localizacao || null,
                km_inicial: km,
                itens_checklist: estadoItens,
                total_ok: vals.filter(v => v === 'CONFORME').length,
                total_nok: vals.filter(v => v === 'NÃO CONFORME').length,
                total_na: vals.filter(v => v === 'N/A').length,
                observacoes: observacoes || null,
                motorista,
                criado_por: usuarioAtual
            };

            let movimentacaoPayload = null;
            let configPayload = null;

            if (iniciarUso) {
                let tipoUtilizacao = 'COMPARTILHADO';
                if (veic.regime_uso === 'FIXO') {
                    const fixoNorm = (veic.motorista_fixo || '').trim().toLowerCase();
                    tipoUtilizacao = (motorista.toLowerCase() === fixoNorm) ? 'TITULAR' : 'EMPRESTIMO_FIXO';
                }

                movimentacaoPayload = {
                    filial_id: filialId,
                    frota_documento_id: veic.doc_id,
                    placa: veic.placa,
                    modelo: veic.modelo,
                    regime_veiculo: veic.regime_uso,
                    motorista_fixo: veic.motorista_fixo || null,
                    condutor_atual: motorista,
                    tipo_utilizacao: tipoUtilizacao,
                    destino,
                    km_saida: km,
                    combustivel_saida: combustivel,
                    data_saida: dataSaidaIso,
                    porteiro_saida: usuarioAtual,
                    obs_saida: observacoes ? `[Checklist] ${observacoes}` : 'Saída iniciada via Checklist',
                    status: 'EM_ABERTO'
                };

                configPayload = {
                    frota_documento_id: veic.doc_id,
                    filial_id: filialId,
                    placa: veic.placa,
                    regime_uso: veic.regime_uso,
                    motorista_fixo: veic.motorista_fixo || null,
                    setor_responsavel: veic.setor_responsavel || null,
                    km_atual: km,
                    status: 'EM_USO',
                    atualizado_em: new Date().toISOString()
                };
            }

            const registroCompleto = {
                local_id: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                payload,
                movimentacao_payload: movimentacaoPayload,
                config_payload: configPayload,
                evidencias_blobs: evidenciasBlobs,
                assinatura_blob: assBlob
            };

            if (navigator.onLine) {
                try {
                    await enviarRegistroParaNuvem(registroCompleto);
                    fecharModalChecklistFL();
                    toast(iniciarUso
                        ? `Checklist salvo e utilização de ${veic.placa} iniciada!`
                        : `Checklist de ${veic.placa} salvo!`);
                    if (typeof window.initFrotaLeves === 'function') await window.initFrotaLeves();
                    return;
                } catch (errOnline) {
                    console.warn('[Checklist FL] Falha online, salvando offline:', errOnline);
                }
            }

            await salvarNaFilaOffline(registroCompleto);
            const pendentes = await listarFilaOffline();
            atualizarBadgeOfflineUI(pendentes.length);
            fecharModalChecklistFL();
            toast(`Sem internet: Checklist e saída de ${veic.placa} salvos no aparelho! Serão enviados automaticamente quando conectar.`, 'info');
            window.carregarChecklistsRealizadosFL();
        } catch (e) {
            console.error('[Checklist FL] Erro:', e);
            toast('Erro ao salvar checklist: ' + e.message, 'error');
        } finally {
            btn.disabled = false;
            toggleCamposSaidaChecklistFL();
        }
    };
})();