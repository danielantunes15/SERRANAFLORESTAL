// ==================== modules/manutencao/painel_tv/painel_tv.js ====================
// Gerenciador exclusivo do Modo TV (Imersivo), Relógio, Cards, Realtime e Anúncios por Voz

if (typeof window.isFirstRenderTV === 'undefined') {
    window.osNovasAnunciadas = new Set();
    window.osLiberadasAnunciadas = new Set();
    window.osAbertasVistasTV = new Set();
    window.osLiberadasNaSessaoTV = new Map();
    window.frotasDocumentosTV = null;
    window.frotasDocumentosTVCarregando = false;
    window.isFirstRenderTV = true;
    window.tvDadosOSRecebidos = false;
    window.isGongoTocando = false;
    window.tvPaginaAtual = 0; // Controle do Carrossel de Páginas
    window.tvPausarCarrossel = false; // Trava a paginação se houver OS finalizada na tela
    window.tvAudioMudo = false; // Controle de áudio (Mudo/Ativo)
    window.tvRealtimeChannel = null;
    window.tvRealtimeDebounce = null;
}

// ================== AUXILIARES DE DATA E NORMALIZAÇÃO ==================
function corrigirDataSupabaseTV(dateStr) {
    if (!dateStr || dateStr === 'null' || dateStr === 'undefined') return null;
    let str = String(dateStr).trim();

    if (!str.includes('T')) str = str.replace(' ', 'T');
    str = str.replace(/(Z|[+-]\d{2}(:\d{2})?)$/i, '');
    str = str.replace(/\.(\d{3})\d+/, '.$1');
    str += '-03:00';

    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
}

function normalizarIdentTV(valor) {
    return String(valor || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normalizarTextoTV(texto) {
    return String(texto || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function formatarTempoPatioTV(diffMs) {
    if (!diffMs || diffMs <= 0) return { texto: '00:00', totalHoras: 0, totalMinutos: 0 };

    const totalMinutos = Math.floor(diffMs / (1000 * 60));
    const totalHoras = Math.floor(totalMinutos / 60);
    const minutos = totalMinutos % 60;

    if (totalHoras >= 24) {
        const dias = Math.floor(totalHoras / 24);
        const horasRestantes = totalHoras % 24;
        return {
            texto: `${dias}d ${String(horasRestantes).padStart(2, '0')}h`,
            totalHoras,
            totalMinutos
        };
    }

    return {
        texto: `${String(totalHoras).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`,
        totalHoras,
        totalMinutos
    };
}

function formatarPrevisaoSeguraTV(dateStr) {
    if (typeof formatarDataHoraBrasil === 'function') {
        return formatarDataHoraBrasil(dateStr);
    }
    const d = corrigirDataSupabaseTV(dateStr);
    if (!d) return '--/-- --:--';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function obterFilialAtualTV() {
    if (typeof window.filialSelecionadaId !== 'undefined' && window.filialSelecionadaId) return window.filialSelecionadaId;
    if (typeof window.filialAtualId !== 'undefined' && window.filialAtualId) return window.filialAtualId;
    const sel = document.getElementById('seletor-filial') || document.getElementById('filtro-filial-global');
    if (sel && sel.value && sel.value !== 'TODAS') return sel.value;
    return null;
}

// ================== BUSCA OTIMIZADA DE O.S. E REALTIME ==================
async function buscarOSAtualizadasTV() {
    if (document.hidden) return;

    if (window.supabaseClient) {
        try {
            const agora = new Date();
            const inicioDiaStr = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}T00:00:00`;

            let query = window.supabaseClient.from('ordens_servico')
                .select('id, numero_os, placa, tipo, status, prioridade, data_abertura, data_conclusao, previsao_entrega, previsao, mecanico_responsavel, mecanico, problema, motorista')
                .eq('inativa', 0)
                .or(`status.neq.Concluída,data_conclusao.gte.${inicioDiaStr}`);

            if (typeof window.aplicarFiltroFilial === 'function') {
                query = window.aplicarFiltroFilial(query);
            }

            const { data, error } = await query;

            if (!error && data) {
                window.ordensServico = data;
                window.tvDadosOSRecebidos = true;
                if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
            } else {
                throw error;
            }
        } catch (e) {
            console.error("Erro na busca inteligente da TV:", e);
            if (typeof carregarDadosOS === 'function') {
                await carregarDadosOS();
                window.tvDadosOSRecebidos = true;
                if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
            }
        }
    } else if (typeof carregarDadosOS === 'function') {
        await carregarDadosOS();
        window.tvDadosOSRecebidos = true;
        if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
    }
}

function conectarRealtimeTV() {
    if (!window.supabaseClient || typeof window.supabaseClient.channel !== 'function') return;

    desconectarRealtimeTV();

    const filialId = obterFilialAtualTV();
    const configFiltro = {
        event: '*',
        schema: 'public',
        table: 'ordens_servico'
    };

    if (filialId && !isNaN(Number(filialId))) {
        configFiltro.filter = `filial_id=eq.${Number(filialId)}`;
    }

    const nomeCanal = `painel_tv_os_${filialId || 'global'}_${Date.now()}`;

    window.tvRealtimeChannel = window.supabaseClient
        .channel(nomeCanal)
        .on('postgres_changes', configFiltro, () => {
            if (window.tvRealtimeDebounce) clearTimeout(window.tvRealtimeDebounce);
            window.tvRealtimeDebounce = setTimeout(() => {
                buscarOSAtualizadasTV();
            }, 800);
        })
        .subscribe();
}

function desconectarRealtimeTV() {
    if (window.tvRealtimeDebounce) {
        clearTimeout(window.tvRealtimeDebounce);
        window.tvRealtimeDebounce = null;
    }
    if (window.tvRealtimeChannel && window.supabaseClient) {
        try {
            window.supabaseClient.removeChannel(window.tvRealtimeChannel);
        } catch (e) {
            console.warn("Aviso ao encerrar canal Realtime da TV:", e);
        }
        window.tvRealtimeChannel = null;
    }
}

// ================== CARGA LEVE DE FROTAS ATIVAS (frotas_documentos) ==================
async function carregarFrotasDocumentosTV(forcar = false) {
    if (!window.supabaseClient) return;
    if (window.frotasDocumentosTVCarregando && !forcar) return;

    window.frotasDocumentosTVCarregando = true;
    try {
        let queryFrota = window.supabaseClient
            .from('frotas_documentos')
            .select('placa, tipo_veiculo, apelido, numero_go, ativo, status_operacional, filial_id')
            .eq('ativo', true);

        if (typeof window.aplicarFiltroFilial === 'function') {
            queryFrota = window.aplicarFiltroFilial(queryFrota);
        }

        const { data, error } = await queryFrota;
        if (!error && Array.isArray(data)) {
            window.frotasDocumentosTV = data;
            if (document.getElementById('tvCardsContainer') && typeof renderizarCardsTV === 'function') {
                renderizarCardsTV();
            }
        }
    } catch (e) {
        console.warn("Aviso ao carregar frotas_documentos no Painel TV:", e);
    } finally {
        window.frotasDocumentosTVCarregando = false;
    }
}

function construirMapaFrotasTV() {
    const mapaIdentChave = new Map();
    const mapaChaveInfo = new Map();
    const setTritrem = new Set();
    const setGrua = new Set();

    if (Array.isArray(window.frotasDocumentosTV)) {
        window.frotasDocumentosTV.forEach(f => {
            if (f.ativo === false) return;
            const stOp = normalizarTextoTV(f.status_operacional || 'ATIVO');
            if (stOp !== 'ATIVO') return;

            const tipo = normalizarTextoTV(f.tipo_veiculo);
            let categoria = null;
            if (tipo.includes('CAVALO')) categoria = 'TRITREM';
            else if (tipo.includes('GRUA')) categoria = 'GRUA';
            else return;

            const identBruto = f.placa || f.numero_go || f.apelido || '';
            const chave = normalizarIdentTV(identBruto);
            if (!chave) return;

            if (categoria === 'TRITREM') setTritrem.add(chave);
            else setGrua.add(chave);

            const info = {
                chave,
                categoria,
                placa: f.placa ? String(f.placa).trim().toUpperCase() : '',
                numero_frota: String(f.apelido || f.numero_go || '').trim().toUpperCase(),
                go: String(f.numero_go || '').trim().toUpperCase(),
                carreta1: '',
                carreta2: '',
                carreta3: ''
            };

            mapaChaveInfo.set(chave, info);

            [f.placa, f.numero_go, f.apelido].forEach(ident => {
                const norm = normalizarIdentTV(ident);
                if (norm) mapaIdentChave.set(norm, chave);
            });
        });
    } else if (typeof frotasManutencao !== 'undefined' && Array.isArray(frotasManutencao)) {
        frotasManutencao.filter(f => f.status === 'Ativo').forEach(f => {
            const catRaw = normalizarTextoTV(f.categoria);
            const categoria = catRaw === 'GRUA' ? 'GRUA' : (catRaw === 'TRITREM' ? 'TRITREM' : null);
            if (!categoria) return;

            const chave = normalizarIdentTV(f.cavalo || f.go || f.numero_frota);
            if (!chave) return;

            if (categoria === 'TRITREM') setTritrem.add(chave);
            else setGrua.add(chave);

            mapaChaveInfo.set(chave, {
                chave,
                categoria,
                placa: String(f.cavalo || '').trim().toUpperCase(),
                numero_frota: String(f.numero_frota || '').trim().toUpperCase(),
                go: String(f.go || '').trim().toUpperCase(),
                carreta1: f.carreta1 || '',
                carreta2: f.carreta2 || '',
                carreta3: f.carreta3 || ''
            });

            [f.cavalo, f.go, f.numero_frota].forEach(ident => {
                const norm = normalizarIdentTV(ident);
                if (norm) mapaIdentChave.set(norm, chave);
            });
        });
    }

    if (typeof frotasManutencao !== 'undefined' && Array.isArray(frotasManutencao)) {
        frotasManutencao.forEach(fm => {
            const normCav = normalizarIdentTV(fm.cavalo);
            const normGo = normalizarIdentTV(fm.go);
            const chave = mapaIdentChave.get(normCav) || mapaIdentChave.get(normGo);
            if (chave && mapaChaveInfo.has(chave)) {
                const info = mapaChaveInfo.get(chave);
                if (!info.carreta1 && fm.carreta1) info.carreta1 = fm.carreta1;
                if (!info.carreta2 && fm.carreta2) info.carreta2 = fm.carreta2;
                if (!info.carreta3 && fm.carreta3) info.carreta3 = fm.carreta3;
                if (!info.go && fm.go) info.go = String(fm.go).trim().toUpperCase();
            }
        });
    }

    return { mapaIdentChave, mapaChaveInfo, setTritrem, setGrua };
}

// ================== PREPARAÇÃO DA API DE VOZ ==================
if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = function() {
        window.speechSynthesis.getVoices();
    };
}

// ================== CONTROLE DE ÁUDIO ==================
window.toggleAudioTV = function() {
    window.tvAudioMudo = !window.tvAudioMudo;
    const btn = document.getElementById('btnTvAudio');
    if (btn) {
        if (window.tvAudioMudo) {
            btn.classList.add('muted');
            btn.innerHTML = '<i class="fas fa-volume-mute"></i> Som Mudo';
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
            window.isGongoTocando = false;
        } else {
            btn.classList.remove('muted');
            btn.innerHTML = '<i class="fas fa-volume-up"></i> Som Ativo';
            if ('speechSynthesis' in window) {
                let u = new SpeechSynthesisUtterance('');
                u.volume = 0;
                window.speechSynthesis.speak(u);
            }
        }
    }
};

// ================== LÓGICA DE ÁUDIO E VOZ (COM GONGO) ==================
function tocarGongoSintetizado(callback) {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw new Error("Áudio não suportado");

        const ctx = new AudioContext();
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gainNode = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';

        osc1.frequency.setValueAtTime(659.25, ctx.currentTime);
        osc2.frequency.setValueAtTime(523.25, ctx.currentTime + 0.5);

        gainNode.gain.setValueAtTime(0, ctx.currentTime);

        gainNode.gain.linearRampToValueAtTime(0.6, ctx.currentTime + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

        gainNode.gain.linearRampToValueAtTime(0.6, ctx.currentTime + 0.55);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.5);

        osc1.connect(gainNode);
        osc2.connect(gainNode);
        gainNode.connect(ctx.destination);

        osc1.start(ctx.currentTime);
        osc1.stop(ctx.currentTime + 0.5);

        osc2.start(ctx.currentTime + 0.5);
        osc2.stop(ctx.currentTime + 1.5);

        setTimeout(() => {
            if (callback) callback();
        }, 1600);
    } catch (e) {
        console.warn("Aviso: Falha ao tocar o gongo inicial.", e);
        if (callback) callback();
    }
}

function anunciarComGongo(texto) {
    if (window.tvAudioMudo) return;
    if (!('speechSynthesis' in window)) return;

    const executarVoz = () => {
        if (window.tvAudioMudo) {
            window.isGongoTocando = false;
            return;
        }
        window.speechSynthesis.cancel();

        setTimeout(() => {
            const utterance = new SpeechSynthesisUtterance(texto);
            utterance.lang = 'pt-BR';
            utterance.rate = 0.85;
            utterance.pitch = 1;
            utterance.volume = 1;

            const vozes = window.speechSynthesis.getVoices();
            const vozBR = vozes.find(v =>
                v.lang.toLowerCase() === 'pt-br' ||
                v.lang.toLowerCase() === 'pt_br' ||
                v.name.toLowerCase().includes('brasil') ||
                v.name.toLowerCase().includes('portuguese')
            );

            if (vozBR) {
                utterance.voice = vozBR;
            }

            window.speechSynthesis.resume();

            utterance.onerror = function(e) {
                console.warn("Erro na síntese de voz:", e);
                window.isGongoTocando = false;
            };

            utterance.onend = function() {
                window.isGongoTocando = false;
            };

            window.speechSynthesis.speak(utterance);

            if (window.speechSynthesis.isPaused) {
                window.speechSynthesis.resume();
            }
        }, 100);
    };

    if (window.isGongoTocando || window.speechSynthesis.speaking) {
        setTimeout(() => anunciarComGongo(texto), 2000);
        return;
    }

    window.isGongoTocando = true;

    tocarGongoSintetizado(() => {
        executarVoz();
    });
}

window.falarVeiculoLiberado = function(placa, frota) {
    let placaFalada = String(placa).split('').join(' ');
    let texto = `Atenção Pátio! Veículo placa ${placaFalada} , liberado da oficina.`;
    if (frota && frota !== '' && normalizarIdentTV(frota) !== normalizarIdentTV(placa)) {
        texto += ` Número da Frota: ${frota}.`;
    }
    anunciarComGongo(texto);
};

window.falarNovaOS = function(numero, tipo, placa) {
    let placaFalada = String(placa).split('').join(' ');

    let tipoLimpo = String(tipo).replace('Manutenção', '').replace('- P.A Serrana', '').trim();
    if (tipoLimpo === '') tipoLimpo = 'Manutenção';

    let texto = `Atenção Oficina! Nova Ordem de Serviço número ${numero}. Serviço de ${tipoLimpo}, para o veículo placa ${placaFalada}.`;
    anunciarComGongo(texto);
};

// =======================================================================

if (!window.tvEventListenersConfigured) {
    window.addEventListener('resize', () => {
        if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
    });
    document.addEventListener('fullscreenchange', () => {
        const btnFull = document.getElementById('btnTvFullScreen');
        if (btnFull) {
            btnFull.innerHTML = document.fullscreenElement
                ? '<i class="fas fa-compress"></i> Sair da Tela Cheia'
                : '<i class="fas fa-expand"></i> Tela Cheia';
        }
        if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
    });
    window.tvEventListenersConfigured = true;
}

window.entrarModoTV = function() {
    window.isFirstRenderTV = true;
    window.tvDadosOSRecebidos = false;
    window.osNovasAnunciadas = new Set();
    window.osLiberadasAnunciadas = new Set();
    window.osAbertasVistasTV = new Set();
    window.osLiberadasNaSessaoTV = new Map();
    window.frotasDocumentosTV = null;
    window.tvPaginaAtual = 0;

    carregarFrotasDocumentosTV(true);

    const mainHeader = document.querySelector('.main-header');
    const menuContainer = document.getElementById('menu-container');
    const mainFooter = document.querySelector('.main-footer');
    const mainContent = document.getElementById('conteudo-principal');

    if (mainHeader) mainHeader.style.display = 'none';
    if (menuContainer) menuContainer.style.display = 'none';
    if (mainFooter) mainFooter.style.display = 'none';
    if (mainContent) {
        mainContent.style.padding = '0';
        mainContent.style.margin = '0';
        mainContent.style.width = '100vw';
        mainContent.style.maxWidth = '100%';
    }

    let btnSair = document.getElementById('btnSairTV');
    if (!btnSair) {
        btnSair = document.createElement('button');
        btnSair.id = 'btnSairTV';
        btnSair.innerHTML = '<i class="fas fa-arrow-left"></i> Voltar ao Sistema';
        btnSair.style.cssText = 'position: fixed; bottom: 18px; right: 18px; z-index: 9999; background: rgba(239, 68, 68, 0.9); backdrop-filter: blur(6px); color: white; border: 1px solid rgba(255,255,255,0.2); padding: 10px 20px; border-radius: 10px; font-weight: 700; font-size: 0.95rem; cursor: pointer; box-shadow: 0 6px 18px rgba(0,0,0,0.45); transition: all 0.2s;';
        btnSair.onmouseover = () => btnSair.style.background = '#dc2626';
        btnSair.onmouseout = () => btnSair.style.background = 'rgba(239, 68, 68, 0.9)';
        btnSair.onclick = function() {
            if (document.fullscreenElement) document.exitFullscreen();
            window.navegarPara('os');
        };
        document.body.appendChild(btnSair);
    } else {
        btnSair.style.display = 'block';
    }
};

window.sairModoTV = function() {
    if (window.tvInterval) { clearInterval(window.tvInterval); window.tvInterval = null; }
    if (window.tvFetchInterval) { clearInterval(window.tvFetchInterval); window.tvFetchInterval = null; }
    if (window.tvFrotaFetchInterval) { clearInterval(window.tvFrotaFetchInterval); window.tvFrotaFetchInterval = null; }
    if (window.tvClockInterval) { clearInterval(window.tvClockInterval); window.tvClockInterval = null; }

    desconectarRealtimeTV();

    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    window.isGongoTocando = false;

    const mainHeader = document.querySelector('.main-header');
    const menuContainer = document.getElementById('menu-container');
    const mainFooter = document.querySelector('.main-footer');
    const mainContent = document.getElementById('conteudo-principal');

    if (mainHeader) mainHeader.style.display = '';
    if (menuContainer) menuContainer.style.display = '';
    if (mainFooter) mainFooter.style.display = '';
    if (mainContent) {
        mainContent.style.padding = '';
        mainContent.style.margin = '';
        mainContent.style.width = '';
        mainContent.style.maxWidth = '';
    }

    const painel = document.getElementById('painelTvFundo');
    if (painel) {
        painel.style.zoom = '1';
        painel.style.overflowY = 'auto';
        painel.style.height = 'auto';
    }
    document.body.style.overflow = '';

    const btnSair = document.getElementById('btnSairTV');
    if (btnSair) btnSair.style.display = 'none';
};

window.iniciarRelogioTV = function() {
    atualizarRelogioTV();
    if (!window.tvClockInterval) {
        window.tvClockInterval = setInterval(atualizarRelogioTV, 1000);
    }

    if (window.tvInterval) clearInterval(window.tvInterval);
    if (window.tvFetchInterval) clearInterval(window.tvFetchInterval);
    if (window.tvFrotaFetchInterval) clearInterval(window.tvFrotaFetchInterval);

    carregarFrotasDocumentosTV();
    conectarRealtimeTV();

    // INTERVALO 1: Avança a página do carrossel (a cada 15 segundos)
    window.tvInterval = setInterval(() => {
        if (document.fullscreenElement && !window.tvPausarCarrossel) {
            window.tvPaginaAtual++;
            if (typeof renderizarCardsTV === 'function') renderizarCardsTV();
        }
    }, 15000);

    // INTERVALO 2: Busca de segurança a cada 5 minutos (Realtime cuida do tempo real)
    window.tvFetchInterval = setInterval(() => {
        buscarOSAtualizadasTV();
    }, 300000);

    // INTERVALO 3: Atualiza cadastro de frotas ativas a cada 5 minutos
    window.tvFrotaFetchInterval = setInterval(() => {
        if (!document.hidden) carregarFrotasDocumentosTV();
    }, 300000);
};

window.toggleFullScreenTV = function() {
    if ('speechSynthesis' in window && !window.tvAudioMudo) {
        window.speechSynthesis.cancel();
        let u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
        window.speechSynthesis.resume();
    }

    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.warn("Tela cheia falhou:", err);
        });
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
    }
};

// ================== LÓGICA DE ESCALA INTELIGENTE (FLEX GRID) ==================
window.ajustarEscalaTV = function() {
    const container = document.getElementById('tvCardsContainer');
    const painel = document.getElementById('painelTvFundo');
    if (!container || !painel) return;

    painel.style.zoom = "1";

    if (document.fullscreenElement) {
        painel.style.overflow = 'hidden';
        painel.style.height = '100vh';
        document.body.style.overflow = 'hidden';

        container.style.alignContent = 'stretch';
        container.style.gridTemplateColumns = 'repeat(4, minmax(0, 1fr))';
        container.style.gridTemplateRows = 'repeat(2, minmax(0, 1fr))';
    } else {
        painel.style.overflowY = 'auto';
        painel.style.height = 'auto';
        document.body.style.overflow = '';
        container.style.gridTemplateColumns = 'repeat(auto-fit, minmax(360px, 1fr))';
        container.style.gridTemplateRows = 'auto';
    }
};

function atualizarRelogioTV() {
    const elRelogio = document.getElementById('tvRelogio');
    const elData = document.getElementById('tvData');
    if (!elRelogio || !elData) return;

    const agora = new Date();
    elRelogio.innerText = agora.toLocaleTimeString('pt-BR');
    const opcoesData = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    elData.innerText = agora.toLocaleDateString('pt-BR', opcoesData).toUpperCase();

    const containerTV = document.getElementById('painelTvFundo');
    if (containerTV) {
        const hora = agora.getHours();
        if (hora >= 18 || hora < 6) {
            containerTV.classList.add('modo-noturno');
        } else {
            containerTV.classList.remove('modo-noturno');
        }
    }
}

window.renderizarCardsTV = function() {
    const container = document.getElementById('tvCardsContainer');
    const pagContainer = document.getElementById('tvPaginationContainer');
    if (!container) return;
    if (typeof ordensServico === 'undefined' || !ordensServico) return;

    if (!window.osAbertasVistasTV) window.osAbertasVistasTV = new Set();
    if (!window.osLiberadasNaSessaoTV) window.osLiberadasNaSessaoTV = new Map();

    if (window.frotasDocumentosTV === null && !window.frotasDocumentosTVCarregando) {
        carregarFrotasDocumentosTV();
    }

    const { mapaIdentChave, mapaChaveInfo, setTritrem, setGrua } = construirMapaFrotasTV();

    const agora = new Date();
    const agoraMs = Date.now();
    const hojeInicio = new Date(agora); hojeInicio.setHours(0, 0, 0, 0);
    const hojeFim = new Date(agora); hojeFim.setHours(23, 59, 59, 999);

    const osHoje = ordensServico.filter(o => {
        if (o.tipo === 'Sinistro') return false;
        if (o.tipo && o.tipo.trim().toUpperCase() === 'CAVALO DISPONÍVEL S/ CARRETA') return false;

        let dIni = corrigirDataSupabaseTV(o.data_abertura);
        let dFim = corrigirDataSupabaseTV(o.data_conclusao);
        if (!dIni) return false;

        if (dIni >= hojeInicio && dIni <= hojeFim) return true;
        if (dFim && dFim >= hojeInicio && dFim <= hojeFim) return true;
        if (!dFim && dIni < hojeInicio) return true;
        return false;
    });

    const abertasHoje = osHoje.filter(o => o.status !== 'Concluída' && o.status !== 'Agendada').length;
    const fechadasHoje = osHoje.filter(o => {
        if (o.status !== 'Concluída') return false;
        const dFim = corrigirDataSupabaseTV(o.data_conclusao);
        return dFim && dFim >= hojeInicio;
    }).length;
    const totalOsHoje = osHoje.length;

    const statusParadaKPI = ['Aguardando Oficina', 'Em Manutenção', 'Sinistrado'];
    const setTritremManut = new Set();
    const setGruaManut = new Set();

    ordensServico.forEach(o => {
        if (!o.placa) return;
        if (o.tipo && o.tipo.trim().toUpperCase() === 'CAVALO DISPONÍVEL S/ CARRETA') return;
        if (!statusParadaKPI.includes(String(o.status || '').trim())) return;

        const chave = mapaIdentChave.get(normalizarIdentTV(o.placa));
        if (!chave) return;

        if (setTritrem.has(chave)) setTritremManut.add(chave);
        else if (setGrua.has(chave)) setGruaManut.add(chave);
    });

    const veiculosManutencao = setTritremManut.size;
    const veiculosDisponiveis = Math.max(0, setTritrem.size - veiculosManutencao);
    const gruasManutencao = setGruaManut.size;
    const gruasDisponiveis = Math.max(0, setGrua.size - gruasManutencao);

    let tempoTotalDispMs = setTritrem.size * 24 * 60 * 60 * 1000;
    let tempoManutencaoMs = 0;

    setTritrem.forEach(chaveTritrem => {
        const osCavalo = ordensServico.filter(o => {
            if (!o.placa || o.tipo === 'Sinistro' || o.status === 'Agendada') return false;
            if (o.tipo && o.tipo.trim().toUpperCase() === 'CAVALO DISPONÍVEL S/ CARRETA') return false;
            return mapaIdentChave.get(normalizarIdentTV(o.placa)) === chaveTritrem;
        });

        let tempoParadoCavalo = 0;
        osCavalo.forEach(os => {
            const osIni = corrigirDataSupabaseTV(os.data_abertura);
            const osFim = corrigirDataSupabaseTV(os.data_conclusao) || hojeFim;
            if (!osIni) return;

            const overlapInicio = osIni > hojeInicio ? osIni : hojeInicio;
            const overlapFim = osFim < hojeFim ? osFim : hojeFim;

            if (overlapInicio < overlapFim) {
                tempoParadoCavalo += (overlapFim - overlapInicio);
            }
        });

        const maxDiaMs = 24 * 60 * 60 * 1000;
        tempoManutencaoMs += Math.min(tempoParadoCavalo, maxDiaMs);
    });

    if (tempoManutencaoMs > tempoTotalDispMs) tempoManutencaoMs = tempoTotalDispMs;
    const dmDiaNum = tempoTotalDispMs > 0 ? (((tempoTotalDispMs - tempoManutencaoMs) / tempoTotalDispMs) * 100) : 100;
    const dmDia = dmDiaNum.toFixed(1);

    if (document.getElementById('tvKpiTotal')) document.getElementById('tvKpiTotal').innerText = totalOsHoje;
    if (document.getElementById('tvKpiAbertas')) document.getElementById('tvKpiAbertas').innerText = abertasHoje;
    if (document.getElementById('tvKpiFechadas')) document.getElementById('tvKpiFechadas').innerText = fechadasHoje;

    const elDM = document.getElementById('tvKpiDM');
    if (elDM) {
        elDM.innerText = dmDia + '%';
        elDM.classList.remove('kpi-text-green', 'kpi-text-amber', 'kpi-text-red');
        if (dmDiaNum >= 90) elDM.classList.add('kpi-text-green');
        else if (dmDiaNum >= 80) elDM.classList.add('kpi-text-amber');
        else elDM.classList.add('kpi-text-red');
    }

    if (document.getElementById('tvKpiDisponiveis')) document.getElementById('tvKpiDisponiveis').innerText = veiculosDisponiveis;
    if (document.getElementById('tvKpiEmManutencao')) document.getElementById('tvKpiEmManutencao').innerText = veiculosManutencao;
    if (document.getElementById('tvKpiGruasDisponiveis')) document.getElementById('tvKpiGruasDisponiveis').innerText = gruasDisponiveis;
    if (document.getElementById('tvKpiGruasManutencao')) document.getElementById('tvKpiGruasManutencao').innerText = gruasManutencao;

    const TEMPO_EXIBICAO_LIBERADO_MS = 3 * 60 * 1000; // 3 minutos
    const LIMITE_IDADE_NOVA_OS_MIN = 10; // Só anuncia por voz se a O.S. tiver menos de 10 minutos

    const osAtivas = ordensServico.filter(o => {
        if (o.tipo === 'Sinistro') return false;

        if (o.status === 'Aguardando Oficina' || o.status === 'Em Manutenção') {
            window.osAbertasVistasTV.add(o.id);
            return true;
        }

        if (o.status === 'Concluída') {
            if (window.isFirstRenderTV) return false;

            if (window.osAbertasVistasTV.has(o.id)) {
                if (!window.osLiberadasNaSessaoTV.has(o.id)) {
                    window.osLiberadasNaSessaoTV.set(o.id, agoraMs);
                }

                const tempoDesdeLiberacao = agoraMs - window.osLiberadasNaSessaoTV.get(o.id);

                if (tempoDesdeLiberacao <= TEMPO_EXIBICAO_LIBERADO_MS) {
                    if (!window.osLiberadasAnunciadas.has(o.id)) {
                        window.osLiberadasAnunciadas.add(o.id);
                        const chave = mapaIdentChave.get(normalizarIdentTV(o.placa));
                        const infoFrota = chave ? mapaChaveInfo.get(chave) : null;
                        falarVeiculoLiberado(o.placa || '', infoFrota ? infoFrota.numero_frota : '');
                        window.tvPaginaAtual = 0;
                    }
                    return true;
                } else {
                    window.osAbertasVistasTV.delete(o.id);
                    window.osLiberadasNaSessaoTV.delete(o.id);
                    return false;
                }
            }
        }
        return false;
    });

    osAtivas.forEach(o => {
        if (o.status !== 'Concluída') {
            if (window.isFirstRenderTV) {
                window.osNovasAnunciadas.add(o.id);
            } else if (!window.osNovasAnunciadas.has(o.id)) {
                window.osNovasAnunciadas.add(o.id);

                // Trava de segurança: nunca anuncia O.S. antiga (mais de 10 minutos desde a abertura)
                const dataAbertura = corrigirDataSupabaseTV(o.data_abertura);
                const idadeMinutos = dataAbertura ? (agora - dataAbertura) / (1000 * 60) : 999;

                if (idadeMinutos >= -2 && idadeMinutos <= LIMITE_IDADE_NOVA_OS_MIN) {
                    falarNovaOS(o.numero_os || o.id, o.tipo || 'Manutenção', o.placa || 'Não informada');
                    window.tvPaginaAtual = 0;
                }
            }
        }
    });

    // Só encerra a carga inicial depois que realmente houver dados carregados
    if (ordensServico.length > 0 || window.tvDadosOSRecebidos) {
        window.isFirstRenderTV = false;
    }

    if (osAtivas.length === 0) {
        container.innerHTML = `
            <div class="tv-empty-state">
                <i class="fas fa-check-circle"></i>
                <h1>PÁTIO VAZIO</h1>
                <p>Nenhum veículo aguardando manutenção no momento.</p>
            </div>
        `;
        if (pagContainer) pagContainer.style.display = 'none';
        window.tvPausarCarrossel = false;
        window.ajustarEscalaTV();
        return;
    }

    osAtivas.sort((a, b) => {
        if (a.status === 'Concluída' && b.status !== 'Concluída') return -1;
        if (a.status !== 'Concluída' && b.status === 'Concluída') return 1;

        const pesoPri = { 'Urgente': 4, 'Alta': 3, 'Normal': 2, 'Baixa': 1 };
        const pA = pesoPri[a.prioridade] || 0;
        const pB = pesoPri[b.prioridade] || 0;
        if (pA !== pB) return pB - pA;

        const dA = corrigirDataSupabaseTV(a.data_abertura) || new Date(0);
        const dB = corrigirDataSupabaseTV(b.data_abertura) || new Date(0);
        return dA - dB;
    });

    const MAX_CARDS_PAGINA = 8;
    const totalPaginas = Math.ceil(osAtivas.length / MAX_CARDS_PAGINA);

    if (window.tvPaginaAtual >= totalPaginas) {
        window.tvPaginaAtual = 0;
    }

    const osParaExibir = document.fullscreenElement
        ? osAtivas.slice(window.tvPaginaAtual * MAX_CARDS_PAGINA, (window.tvPaginaAtual + 1) * MAX_CARDS_PAGINA)
        : osAtivas;

    window.tvPausarCarrossel = osParaExibir.some(os => os.status === 'Concluída');

    let htmlCards = osParaExibir.map(os => {
        let corPrioridade = '#3b82f6';
        if (os.prioridade === 'Urgente') corPrioridade = '#ef4444';
        else if (os.prioridade === 'Alta') corPrioridade = '#f97316';
        else if (os.prioridade === 'Baixa') corPrioridade = '#10b981';

        let tempoFormatado = { texto: '00:00', totalHoras: 0, totalMinutos: 0 };
        let entradaHoraStr = '--:--';

        if (os.data_abertura) {
            const inicio = corrigirDataSupabaseTV(os.data_abertura);
            if (inicio) {
                const tempoFim = (os.status === 'Concluída' && os.data_conclusao)
                    ? (corrigirDataSupabaseTV(os.data_conclusao) || agora)
                    : agora;

                const diffMs = tempoFim - inicio;
                tempoFormatado = formatarTempoPatioTV(diffMs);

                const ehHoje = inicio.getDate() === agora.getDate() &&
                    inicio.getMonth() === agora.getMonth() &&
                    inicio.getFullYear() === agora.getFullYear();

                const horaFmt = inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                if (ehHoje) {
                    entradaHoraStr = horaFmt;
                } else {
                    const diaFmt = String(inicio.getDate()).padStart(2, '0');
                    const mesFmt = String(inicio.getMonth() + 1).padStart(2, '0');
                    entradaHoraStr = `${diaFmt}/${mesFmt} ${horaFmt}`;
                }
            }
        }

        let colorCronometro = '#ffffff';
        let alertaClass = '';
        if (tempoFormatado.totalHoras >= 24) {
            colorCronometro = '#f87171';
            alertaClass = 'piscar-alerta';
        } else if (tempoFormatado.totalHoras >= 12) {
            colorCronometro = '#fbbf24';
        }

        const chaveFrota = mapaIdentChave.get(normalizarIdentTV(os.placa));
        const frotaVinculada = (chaveFrota && mapaChaveInfo.get(chaveFrota)) || {};

        const isCategoriaDiferente = frotaVinculada.categoria && frotaVinculada.categoria !== 'TRITREM';
        const numeroFrota = frotaVinculada.numero_frota || '';
        const placaExibicao = os.placa || 'S/ PLACA';

        const tituloVeiculo = (numeroFrota && normalizarIdentTV(numeroFrota) !== normalizarIdentTV(placaExibicao))
            ? `${numeroFrota} - ${placaExibicao}`
            : placaExibicao;

        const mecBruto = String(os.mecanico_responsavel || os.mecanico || '').trim();
        const semMecanico = os.status !== 'Concluída' && (!mecBruto || normalizarTextoTV(mecBruto) === 'NAO ATRIBUIDO');
        const semMecanicoCritico = semMecanico && tempoFormatado.totalMinutos >= 30;
        const nomeDoMecanico = semMecanico ? 'NÃO ATRIBUÍDO' : (mecBruto || 'NÃO ATRIBUÍDO');
        const classeMecanico = semMecanicoCritico
            ? 'sem-mecanico-critico'
            : (semMecanico ? 'sem-mecanico' : '');

        let conjuntosBadge = '';
        if (numeroFrota) {
            conjuntosBadge += `<span class="tv-badge tv-badge-fr">FR: ${numeroFrota}</span>`;
        }
        if (frotaVinculada.go && normalizarIdentTV(frotaVinculada.go) !== normalizarIdentTV(numeroFrota)) {
            conjuntosBadge += `<span class="tv-badge tv-badge-go">GO: ${frotaVinculada.go}</span>`;
        }
        conjuntosBadge += [frotaVinculada.carreta1, frotaVinculada.carreta2, frotaVinculada.carreta3]
            .filter(Boolean)
            .map(c => `<span class="tv-badge tv-badge-carreta">${c}</span>`)
            .join('');

        if (semMecanico) {
            conjuntosBadge += `<span class="tv-badge tv-badge-sem-mecanico ${semMecanicoCritico ? 'critico' : ''}"><i class="fas fa-user-clock"></i> SEM MECÂNICO</span>`;
        }

        let avisoPrevisao = '';
        let campoPrevisao = os.previsao_entrega || os.previsao;
        if (campoPrevisao) {
            const dataPrevisao = corrigirDataSupabaseTV(campoPrevisao);
            if (dataPrevisao && agora > dataPrevisao) {
                avisoPrevisao = `<div class="tv-previsao-bar tv-previsao-vencida">⚠️ PREVISÃO VENCIDA: ${formatarPrevisaoSeguraTV(campoPrevisao)}</div>`;
            } else {
                avisoPrevisao = `<div class="tv-previsao-bar tv-previsao-ok">⏱️ PREVISÃO: ${formatarPrevisaoSeguraTV(campoPrevisao)}</div>`;
                if (os.status !== 'Concluída') colorCronometro = '#34d399';
                alertaClass = '';
            }
        } else {
            avisoPrevisao = `<div class="tv-previsao-bar tv-previsao-aguardando">AGUARDANDO PREVISÃO</div>`;
        }

        let textoStatus = os.status === 'Em Manutenção' ? '🔧 EM MANUTENÇÃO' : '🕑 AGUARDANDO ATENDIMENTO';
        let statusClass = os.status === 'Em Manutenção' ? 'status-manutencao' : 'status-aguardando';
        let categoriaClass = isCategoriaDiferente ? 'categoria-especial' : '';

        if (os.status === 'Concluída') {
            textoStatus = '✅ VEÍCULO LIBERADO';
            statusClass = 'status-liberado';
            categoriaClass = '';
            alertaClass = 'card-liberado';
            avisoPrevisao = `<div class="tv-previsao-bar tv-previsao-liberado">PRONTO PARA RODAR</div>`;
            colorCronometro = '#34d399';
        }

        return `
            <article class="tv-card ${statusClass} ${categoriaClass} ${alertaClass}">
                <div class="tv-card-top">
                    <div class="tv-card-id-block">
                        <div class="tv-card-meta">O.S. #${os.numero_os || os.id} • ${textoStatus}</div>
                        <div class="tv-card-placa">${tituloVeiculo}</div>
                    </div>
                    <span class="tv-priority-pill" style="background: ${corPrioridade};">${os.prioridade || 'Normal'}</span>
                </div>

                <div class="tv-badges-row">${conjuntosBadge}</div>

                <div class="tv-card-body">
                    <div class="tv-card-tipo">${os.tipo || '-'}</div>
                    <div class="tv-card-info">Motorista: <strong>${os.motorista || '-'}</strong></div>
                    <div class="tv-card-info tv-card-mecanico ${classeMecanico}">Mecânico: <strong>${nomeDoMecanico}</strong></div>
                    <div class="tv-card-detalhe">Detalhe: ${os.problema || 'Nenhum detalhe reportado'}</div>
                </div>

                <div class="tv-card-footer">
                    <div class="tv-entrada-box">
                        ENTRADA
                        <strong>${entradaHoraStr}</strong>
                    </div>
                    <div class="tv-tempo-box">
                        <div class="tv-tempo-label">TEMPO NO PÁTIO</div>
                        <div class="tv-tempo-valor" style="color: ${colorCronometro};">${tempoFormatado.texto}</div>
                    </div>
                </div>

                <div class="tv-previsao-wrap">${avisoPrevisao}</div>
            </article>
        `;
    }).join('');

    container.innerHTML = htmlCards;

    if (document.fullscreenElement && totalPaginas > 1) {
        let dotsHtml = '';
        for (let i = 0; i < totalPaginas; i++) {
            dotsHtml += `<span class="tv-pag-dot ${i === window.tvPaginaAtual ? 'active' : ''}"></span>`;
        }

        let msgAviso = window.tvPausarCarrossel
            ? `<span style="color: #34d399; font-weight: 600;">(Pausado — Veículo liberado na tela)</span>`
            : `<span style="color: #64748b; font-weight: 500;">(Alternância automática a cada 15s)</span>`;

        if (pagContainer) {
            pagContainer.innerHTML = `
                <div class="tv-pagination-bar">
                    <div class="tv-pag-info">
                        <span>PÁGINA ${window.tvPaginaAtual + 1} DE ${totalPaginas}</span>
                        ${msgAviso}
                    </div>
                    <div class="tv-pag-dots">${dotsHtml}</div>
                    <div class="tv-pag-progress ${window.tvPausarCarrossel ? 'paused' : ''}"></div>
                </div>
            `;
            pagContainer.style.display = 'block';
        }
    } else {
        if (pagContainer) {
            pagContainer.innerHTML = '';
            pagContainer.style.display = 'none';
        }
    }

    window.ajustarEscalaTV();
};