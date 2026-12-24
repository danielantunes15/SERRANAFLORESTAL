// ==================== modules/tecnologia/auditoria_logs/auditoria_logs.js ====================

let todosLogsCarregados = [];
let pontosMapaAuditoria = [];
let topModulosCache = [];
let paginaAtualLogs = 1;
let totalRegistrosLogs = 0;
let abaAtualAuditoria = 'feed';
let modoPeriodoRapido = 'hoje';
let filtroLinhaTempo = { tabela: null, registroId: null };

let mapaLeafletAuditoria = null;
let camadaMarcadoresAuditoria = null;
let camadaBaseAtual = null;
let camadaRotulosAtual = null;
let tipoCamadaMapaAtual = 'satelite';

const GEO_CACHE_KEY = 'serrana_audit_geo_v1';
let promessaGeoSessao = null;

// ----------------- HELPERS DE SEGURANÇA, FUSO HORÁRIO LOCAL E NOTIFICAÇÃO -----------------
function escAudit(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarDataLocalYYYYMMDD(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function obterOffsetLocalISO() {
    const min = -new Date().getTimezoneOffset();
    const sinal = min >= 0 ? '+' : '-';
    const abs = Math.abs(min);
    const hh = String(Math.floor(abs / 60)).padStart(2, '0');
    const mm = String(abs % 60).padStart(2, '0');
    return `${sinal}${hh}:${mm}`;
}

function notificarAudit(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true, position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : (tipo === 'warning' ? 'warning' : 'info')),
            title: msg, showConfirmButton: false, timer: 3200,
            background: '#0f172a', color: '#f8fafc'
        });
    } else {
        alert(msg);
    }
}

function usuarioPodeRestaurarLixeira() {
    const u = window.currentUser || null;
    if (!u) return false;
    if (u.role === 'SuperAdmin') return true;
    if (typeof window.podeExecutar === 'function') {
        return window.podeExecutar('auditoria_logs', 'excluir');
    }
    return false;
}

// ----------------- GEOLOCALIZAÇÃO SILENCIOSA POR IP (CACHE NA SESSÃO) -----------------
async function obterGeoLocalizacaoSessao() {
    try {
        const cached = sessionStorage.getItem(GEO_CACHE_KEY);
        if (cached) return JSON.parse(cached);
    } catch (e) {}

    if (promessaGeoSessao) return promessaGeoSessao;

    promessaGeoSessao = (async () => {
        const resultadoPadrao = { ip: null, localizacao: null, uf: null, coordenadas: null };
        const fetchComTimeout = (url, ms = 3500) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), ms);
            return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
        };

        try {
            const resp = await fetchComTimeout('https://ipwho.is/');
            if (resp.ok) {
                const d = await resp.json();
                if (d && d.success !== false) {
                    const uf = d.region_code || d.region || '';
                    const cidade = d.city || '';
                    const loc = cidade ? (uf ? `${cidade} - ${uf}` : cidade) : (d.country || null);
                    const coords = (d.latitude && d.longitude) ? `${d.latitude},${d.longitude}` : null;
                    const geo = { ip: d.ip || null, localizacao: loc, uf: uf || null, coordenadas: coords };
                    try { sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(geo)); } catch (e) {}
                    return geo;
                }
            }
        } catch (e) {}

        try {
            const resp2 = await fetchComTimeout('https://ipapi.co/json/');
            if (resp2.ok) {
                const d = await resp2.json();
                if (d && !d.error) {
                    const uf = d.region_code || d.region || '';
                    const cidade = d.city || '';
                    const loc = cidade ? (uf ? `${cidade} - ${uf}` : cidade) : (d.country_name || null);
                    const coords = (d.latitude && d.longitude) ? `${d.latitude},${d.longitude}` : null;
                    const geo = { ip: d.ip || null, localizacao: loc, uf: uf || null, coordenadas: coords };
                    try { sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(geo)); } catch (e) {}
                    return geo;
                }
            }
        } catch (e) {}

        return resultadoPadrao;
    })();

    return promessaGeoSessao;
}

obterGeoLocalizacaoSessao();

// ----------------- INICIALIZAÇÃO DA TELA -----------------
window.renderizarAuditoriaLogs = async function() {
    filtroLinhaTempo = { tabela: null, registroId: null };
    atualizarBannerLinhaTempo();
    destruirMapaAuditoria();

    popularSelectModulosDoMenu();
    await Promise.all([
        carregarFiltroFiliais(),
        carregarSugestoesUsuarios()
    ]);

    aplicarPeriodoRapido('hoje', document.querySelector('.chip-period[data-periodo="hoje"]'), false);
    await buscarLogsAvancados(1);

    if (typeof window.carregarBadgeSaudeSistema === 'function') {
        window.carregarBadgeSaudeSistema();
    }
};

function popularSelectModulosDoMenu() {
    const selectMod = document.getElementById('filtroLogModulo');
    if (!selectMod) return;

    const setoresPadrao = [
        'Sistema', 'Autenticação', 'Segurança', 'Suprimentos', 'RH', 'RH - Advertências',
        'Gestão de Frotas', 'Manutenção', 'Logística', 'Almoxarifado', 'SSMA',
        'Controladoria', 'Indicadores', 'Monitoramento', 'Gerencial', 'Tecnologia', 'Configurações'
    ];
    let setores = [...setoresPadrao];

    if (Array.isArray(window.MAPA_MENUS) && window.MAPA_MENUS.length > 0) {
        const doMenu = [...new Set(window.MAPA_MENUS.map(m => m.setor).filter(Boolean))];
        setores = [...setoresPadrao, ...doMenu];
    }

    const unicos = [...new Set(setores)];
    selectMod.innerHTML = '<option value="">Todos os Módulos</option>' +
        unicos.map(s => `<option value="${escAudit(s)}">${escAudit(s)}</option>`).join('');
}

async function carregarFiltroFiliais() {
    const selectFilial = document.getElementById('filtroLogFilial');
    const grupoFilial = document.getElementById('grupoFiltroFilial');
    if (!selectFilial || !window.supabaseClient) return;

    if (window.currentUser && window.currentUser.role !== 'SuperAdmin' && window.currentUser.role !== 'Admin') {
        if (grupoFilial) grupoFilial.style.display = 'none';
        return;
    }

    try {
        const { data } = await window.supabaseClient.from('filiais').select('id, nome').order('nome');
        if (data && data.length > 0) {
            selectFilial.innerHTML = '<option value="">Todas as Filiais</option>' +
                data.map(f => `<option value="${f.id}">${escAudit(f.nome)}</option>`).join('');
        }
    } catch (e) {
        console.error('Erro ao carregar filiais na auditoria:', e);
    }
}

async function carregarSugestoesUsuarios() {
    const datalist = document.getElementById('listaUsuariosSugestao');
    if (!datalist || !window.supabaseClient) return;

    try {
        const { data } = await window.supabaseClient.from('usuarios').select('username').order('username').limit(200);
        if (data && data.length > 0) {
            datalist.innerHTML = data.map(u => `<option value="${escAudit(u.username)}"></option>`).join('');
        }
    } catch (e) {}
}

// ----------------- FUNÇÃO GLOBAL ÚNICA DE REGISTRO DE AUDITORIA -----------------
window.registrarLogAuditoria = async function(
    modulo,
    acao,
    detalhes,
    severidade = 'Info',
    dados_anteriores = null,
    dados_novos = null,
    tabela_afetada = null,
    registro_id = null,
    ip_address = null
) {
    if (!window.supabaseClient) return;
    const usuarioLogado = window.currentUser ? window.currentUser.username : 'Sistema';
    const moduloLimpo = modulo || 'Sistema';
    const geo = await obterGeoLocalizacaoSessao();

    const logData = {
        usuario: usuarioLogado,
        modulo: moduloLimpo,
        acao: `[${moduloLimpo}] ${acao}`,
        detalhes: detalhes,
        severidade: severidade,
        dados_anteriores: dados_anteriores,
        dados_novos: dados_novos,
        tabela_afetada: tabela_afetada,
        registro_id: registro_id ? registro_id.toString() : null,
        ip_address: ip_address || geo.ip || null,
        localizacao: geo.localizacao || null,
        uf: geo.uf || null,
        coordenadas: geo.coordenadas || null,
        dispositivo: navigator.userAgent ? navigator.userAgent.substring(0, 180) : null,
        data_hora: new Date().toISOString()
    };

    if (typeof window.injetarFilial === 'function') {
        const d = window.injetarFilial({});
        if (d.filial_id) logData.filial_id = d.filial_id;
    }

    try {
        const { error } = await window.supabaseClient.from('logs_exclusao').insert([logData]);
        if (error && (error.message.includes('column') || error.code === '42703')) {
            delete logData.modulo;
            delete logData.dispositivo;
            delete logData.localizacao;
            delete logData.uf;
            delete logData.coordenadas;
            await window.supabaseClient.from('logs_exclusao').insert([logData]);
        }
    } catch (e) {
        console.error('Erro Audit:', e);
    }
};

// ----------------- ABAS, KPIS CLICÁVEIS, PERÍODOS E ATALHOS -----------------
function destacarKpiSeveridade(sev) {
    ['kpiCardTotal', 'kpiCardInfo', 'kpiCardAlerta', 'kpiCardCritico'].forEach(id => {
        document.getElementById(id)?.classList.remove('kpi-active');
    });
    if (!sev) document.getElementById('kpiCardTotal')?.classList.add('kpi-active');
    else if (sev === 'Info') document.getElementById('kpiCardInfo')?.classList.add('kpi-active');
    else if (sev === 'Alerta') document.getElementById('kpiCardAlerta')?.classList.add('kpi-active');
    else if (sev === 'Crítico' || sev === 'Critico') document.getElementById('kpiCardCritico')?.classList.add('kpi-active');
}

window.filtrarPorKpiSeveridade = function(sev) {
    const sel = document.getElementById('filtroLogSeveridade');
    if (sel) sel.value = sev || '';
    destacarKpiSeveridade(sev);

    if (abaAtualAuditoria !== 'feed' && abaAtualAuditoria !== 'lixeira') {
        mudarAbaAuditoria(sev === 'Crítico' ? 'lixeira' : 'feed');
        return;
    }
    buscarLogsAvancados(1);
};

window.mudarAbaAuditoria = function(aba) {
    abaAtualAuditoria = aba;

    document.querySelectorAll('.audit-tab-btn').forEach(b => b.classList.remove('active'));
    const mapBtns = {
        feed: 'tabBtnFeed',
        mapa: 'tabBtnMapa',
        resumo: 'tabBtnResumo',
        anomalias: 'tabBtnAnomalias',
        lixeira: 'tabBtnLixeira',
        saude: 'tabBtnSaude'
    };
    const btnAtivo = document.getElementById(mapBtns[aba]);
    if (btnAtivo) btnAtivo.classList.add('active');

    const visaoTabela = document.getElementById('visaoTabelaLogs');
    const visaoMapa = document.getElementById('visaoMapaAuditoria');
    const visaoResumo = document.getElementById('visaoResumoAuditoria');
    const visaoAnomalias = document.getElementById('visaoAnomaliasAuditoria');
    const visaoSaude = document.getElementById('visaoSaudeSistema');
    const painelFiltros = document.getElementById('painelFiltrosAuditoria');
    const selectSev = document.getElementById('filtroLogSeveridade');

    if (visaoTabela) visaoTabela.style.display = 'none';
    if (visaoMapa) visaoMapa.style.display = 'none';
    if (visaoResumo) visaoResumo.style.display = 'none';
    if (visaoAnomalias) visaoAnomalias.style.display = 'none';
    if (visaoSaude) visaoSaude.style.display = 'none';
    if (painelFiltros) painelFiltros.style.display = aba === 'saude' ? 'none' : 'block';

    if (aba === 'saude') {
        if (visaoSaude) visaoSaude.style.display = 'block';
        if (typeof window.renderizarPainelSaudeSistema === 'function') {
            window.renderizarPainelSaudeSistema();
        }
    } else if (aba === 'mapa') {
        if (visaoMapa) visaoMapa.style.display = 'block';
        renderizarRelacoesMapa();
        setTimeout(() => renderizarMapaAuditoria(), 100);
    } else if (aba === 'resumo') {
        if (visaoResumo) visaoResumo.style.display = 'block';
    } else if (aba === 'anomalias') {
        if (visaoAnomalias) visaoAnomalias.style.display = 'block';
    } else {
        if (visaoTabela) visaoTabela.style.display = 'block';
        if (aba === 'lixeira') {
            if (selectSev) selectSev.value = 'Crítico';
            destacarKpiSeveridade('Crítico');
        } else if (selectSev && selectSev.value === 'Crítico') {
            selectSev.value = '';
            destacarKpiSeveridade('');
        }
        buscarLogsAvancados(1);
    }
};

window.aplicarPeriodoRapido = function(tipo, btnEl, executarBusca = true) {
    modoPeriodoRapido = tipo;
    document.querySelectorAll('.chip-period').forEach(c => c.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    const inputIni = document.getElementById('filtroLogDataInicio');
    const inputFim = document.getElementById('filtroLogDataFim');
    const hoje = new Date();

    if (tipo === 'hoje') {
        const hojeLocal = formatarDataLocalYYYYMMDD(hoje);
        if (inputIni) inputIni.value = hojeLocal;
        if (inputFim) inputFim.value = hojeLocal;
    } else if (tipo === '24h') {
        const ontem = new Date(hoje.getTime() - 24 * 60 * 60 * 1000);
        if (inputIni) inputIni.value = formatarDataLocalYYYYMMDD(ontem);
        if (inputFim) inputFim.value = formatarDataLocalYYYYMMDD(hoje);
    } else if (tipo === '7d') {
        const d7 = new Date(hoje.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (inputIni) inputIni.value = formatarDataLocalYYYYMMDD(d7);
        if (inputFim) inputFim.value = formatarDataLocalYYYYMMDD(hoje);
    } else if (tipo === '30d') {
        const d30 = new Date(hoje.getTime() - 30 * 24 * 60 * 60 * 1000);
        if (inputIni) inputIni.value = formatarDataLocalYYYYMMDD(d30);
        if (inputFim) inputFim.value = formatarDataLocalYYYYMMDD(hoje);
    } else if (tipo === 'todos') {
        if (inputIni) inputIni.value = '';
        if (inputFim) inputFim.value = '';
    }

    if (executarBusca) buscarLogsAvancados(1);
};

window.desmarcarChipsPeriodo = function() {
    modoPeriodoRapido = 'personalizado';
    document.querySelectorAll('.chip-period').forEach(c => c.classList.remove('active'));
};

window.filtrarAtalhoTabela = function(tabela, moduloNome) {
    filtroLinhaTempo = { tabela: tabela, registroId: null };
    atualizarBannerLinhaTempo();
    const selMod = document.getElementById('filtroLogModulo');
    if (selMod && moduloNome) selMod.value = moduloNome;
    const elDet = document.getElementById('filtroLogDetalhe');
    if (elDet) elDet.value = '';
    aplicarPeriodoRapido('30d', document.querySelector('.chip-period[data-periodo="30d"]'), false);
    mudarAbaAuditoria('feed');
};

window.filtrarAtalhoGovernanca = function(tipo) {
    filtroLinhaTempo = { tabela: null, registroId: null };
    atualizarBannerLinhaTempo();
    const selMod = document.getElementById('filtroLogModulo');
    const elDet = document.getElementById('filtroLogDetalhe');
    const selSev = document.getElementById('filtroLogSeveridade');
    if (selMod) selMod.value = '';
    if (elDet) elDet.value = '';
    if (selSev) selSev.value = '';
    destacarKpiSeveridade('');

    if (tipo === 'assinaturas') {
        if (elDet) elDet.value = 'Assinatura Digital';
    } else if (tipo === 'ordens_compra') {
        if (elDet) elDet.value = 'ORDEM_COMPRA';
    } else if (tipo === 'advertencias') {
        if (elDet) elDet.value = 'ADVERTENCIA';
    } else if (tipo === 'seguranca') {
        if (selMod) selMod.value = 'Segurança';
    }

    aplicarPeriodoRapido('30d', document.querySelector('.chip-period[data-periodo="30d"]'), false);
    mudarAbaAuditoria('feed');
};

window.limparFiltrosAuditoria = function() {
    const ids = ['filtroLogFilial', 'filtroLogModulo', 'filtroLogSeveridade', 'filtroLogUsuario', 'filtroLogLocalizacao', 'filtroLogDetalhe'];
    ids.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    destacarKpiSeveridade('');
    filtroLinhaTempo = { tabela: null, registroId: null };
    atualizarBannerLinhaTempo();
    aplicarPeriodoRapido('hoje', document.querySelector('.chip-period[data-periodo="hoje"]'), true);
};

window.abrirLinhaTempoRegistro = function(tabela, registroId) {
    if (!tabela || !registroId) return;
    document.getElementById('modalSnapshot').style.display = 'none';
    filtroLinhaTempo = { tabela, registroId };
    atualizarBannerLinhaTempo();
    aplicarPeriodoRapido('todos', document.querySelector('.chip-period[data-periodo="todos"]'), false);
    mudarAbaAuditoria('feed');
};

window.limparLinhaTempoRegistro = function() {
    filtroLinhaTempo = { tabela: null, registroId: null };
    atualizarBannerLinhaTempo();
    aplicarPeriodoRapido('hoje', document.querySelector('.chip-period[data-periodo="hoje"]'), true);
};

function atualizarBannerLinhaTempo() {
    const banner = document.getElementById('bannerLinhaTempo');
    const texto = document.getElementById('textoLinhaTempo');
    if (!banner || !texto) return;
    if (filtroLinhaTempo.tabela) {
        texto.innerText = filtroLinhaTempo.registroId
            ? `${filtroLinhaTempo.tabela} #${filtroLinhaTempo.registroId}`
            : `Tabela ${filtroLinhaTempo.tabela} (todos os registros)`;
        banner.style.display = 'flex';
    } else {
        banner.style.display = 'none';
    }
}

window.filtrarRapidoPor = function(tipo, valor) {
    if (tipo === 'usuario') document.getElementById('filtroLogUsuario').value = valor;
    if (tipo === 'modulo') document.getElementById('filtroLogModulo').value = valor;
    if (tipo === 'localizacao') document.getElementById('filtroLogLocalizacao').value = valor === 'Não identificada' ? '' : valor;
    mudarAbaAuditoria('feed');
};

// ----------------- MAPA SATÉLITE / HÍBRIDO / NORMAL + RELAÇÕES -----------------
function destruirMapaAuditoria() {
    if (mapaLeafletAuditoria) {
        try { mapaLeafletAuditoria.remove(); } catch (e) {}
        mapaLeafletAuditoria = null;
        camadaMarcadoresAuditoria = null;
        camadaBaseAtual = null;
        camadaRotulosAtual = null;
    }
}

function garantirLeaflet() {
    return new Promise((resolve) => {
        if (typeof window.L !== 'undefined') return resolve(window.L);
        if (!document.querySelector('link[href*="leaflet.css"]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
            document.head.appendChild(link);
        }
        const script = document.createElement('script');
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.onload = () => resolve(window.L || null);
        script.onerror = () => resolve(null);
        document.head.appendChild(script);
    });
}

function aplicarCamadaBaseLeaflet(L, tipo) {
    if (!mapaLeafletAuditoria) return;
    if (camadaBaseAtual) { mapaLeafletAuditoria.removeLayer(camadaBaseAtual); camadaBaseAtual = null; }
    if (camadaRotulosAtual) { mapaLeafletAuditoria.removeLayer(camadaRotulosAtual); camadaRotulosAtual = null; }

    if (tipo === 'normal') {
        camadaBaseAtual = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap', maxZoom: 19 }).addTo(mapaLeafletAuditoria);
    } else if (tipo === 'hibrido') {
        camadaBaseAtual = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri', maxZoom: 19 }).addTo(mapaLeafletAuditoria);
        camadaRotulosAtual = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri', maxZoom: 19 }).addTo(mapaLeafletAuditoria);
    } else {
        camadaBaseAtual = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri', maxZoom: 19 }).addTo(mapaLeafletAuditoria);
    }

    if (camadaMarcadoresAuditoria && typeof camadaMarcadoresAuditoria.bringToFront === 'function') {
        camadaMarcadoresAuditoria.bringToFront();
    }
}

window.trocarCamadaMapa = async function(tipo, btnEl) {
    tipoCamadaMapaAtual = tipo;
    document.querySelectorAll('.layer-btn').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    const L = await garantirLeaflet();
    if (L && mapaLeafletAuditoria) aplicarCamadaBaseLeaflet(L, tipo);
};

window.focarPontoMapa = async function(coordenadas) {
    if (!coordenadas || !coordenadas.includes(',')) return;
    const [lat, lng] = coordenadas.split(',').map(Number);
    if (isNaN(lat) || isNaN(lng)) return;

    if (abaAtualAuditoria !== 'mapa') {
        mudarAbaAuditoria('mapa');
        await new Promise(r => setTimeout(r, 150));
    }
    if (mapaLeafletAuditoria) mapaLeafletAuditoria.setView([lat, lng], 12);
};

function renderizarRelacoesMapa() {
    const elLoc = document.getElementById('relacaoLocalUsuariosContainer');
    const elMod = document.getElementById('relacaoModulosNumerosContainer');

    if (elLoc) {
        if (!pontosMapaAuditoria || pontosMapaAuditoria.length === 0) {
            elLoc.innerHTML = '<p style="color:#94a3b8; font-size:0.82rem; margin:0;">Nenhuma localização com coordenadas no período selecionado.</p>';
        } else {
            elLoc.innerHTML = pontosMapaAuditoria.slice(0, 8).map(p => {
                const usuariosStr = Array.isArray(p.usuarios) && p.usuarios.length > 0 ? p.usuarios.join(', ') : 'Sistema';
                const coordEsc = escAudit(String(p.coordenadas || ''));
                return `
                    <div class="rel-row" onclick="focarPontoMapa('${coordEsc}')" title="Centralizar no mapa">
                        <div class="rel-main">
                            <span class="rel-title"><i class="fas fa-map-marker-alt" style="color:#22d3ee;"></i> ${escAudit(p.localizacao || 'Localização')}</span>
                            <span class="rel-sub"><i class="fas fa-user"></i> ${escAudit(usuariosStr)}</span>
                        </div>
                        <span class="rel-count">${Number(p.qtd || 0).toLocaleString('pt-BR')}</span>
                    </div>
                `;
            }).join('');
        }
    }

    if (elMod) {
        const totalInfo = Number(document.getElementById('kpiTotalInfo')?.innerText.replace(/\D/g, '') || 0);
        const totalAlerta = Number(document.getElementById('kpiTotalAlertas')?.innerText.replace(/\D/g, '') || 0);
        const totalCritico = Number(document.getElementById('kpiTotalCriticos')?.innerText.replace(/\D/g, '') || 0);

        const resumoNiveis = `
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:10px; text-align:center;">
                <div style="background:#0f172a; padding:8px; border-radius:8px; border:1px solid rgba(59,130,246,0.35);">
                    <div style="font-size:0.7rem; color:#60a5fa; font-weight:700;">INFO</div>
                    <strong style="font-size:1.05rem; color:#fff;">${totalInfo.toLocaleString('pt-BR')}</strong>
                </div>
                <div style="background:#0f172a; padding:8px; border-radius:8px; border:1px solid rgba(245,158,11,0.35);">
                    <div style="font-size:0.7rem; color:#fbbf24; font-weight:700;">ALERTAS</div>
                    <strong style="font-size:1.05rem; color:#fff;">${totalAlerta.toLocaleString('pt-BR')}</strong>
                </div>
                <div style="background:#0f172a; padding:8px; border-radius:8px; border:1px solid rgba(239,68,68,0.35);">
                    <div style="font-size:0.7rem; color:#f87171; font-weight:700;">CRÍTICOS</div>
                    <strong style="font-size:1.05rem; color:#fff;">${totalCritico.toLocaleString('pt-BR')}</strong>
                </div>
            </div>
        `;

        const modsHtml = (topModulosCache || []).slice(0, 6).map(m => {
            const modEsc = escAudit(String(m.nome || ''));
            return `
                <div class="rel-row" onclick="filtrarRapidoPor('modulo', '${modEsc}')" title="Filtrar logs deste módulo">
                    <div class="rel-main">
                        <span class="rel-title">${escAudit(m.nome)}</span>
                        <span class="rel-sub">Eventos registrados no período</span>
                    </div>
                    <span class="rel-count" style="background:rgba(168,85,247,0.18); color:#e9d5ff; border-color:rgba(168,85,247,0.4);">${Number(m.qtd || 0).toLocaleString('pt-BR')}</span>
                </div>
            `;
        }).join('');

        elMod.innerHTML = resumoNiveis + (modsHtml || '<p style="color:#94a3b8; font-size:0.82rem; margin:0;">Sem eventos por módulo no período.</p>');
    }
}

async function renderizarMapaAuditoria() {
    const container = document.getElementById('mapaAuditoriaLocalizacoes');
    const contadorEl = document.getElementById('contadorPontosMapa');
    if (!container) return;

    renderizarRelacoesMapa();

    const L = await garantirLeaflet();
    if (!L) {
        container.innerHTML = '<div style="padding:30px; text-align:center; color:#f87171;">Não foi possível carregar o mapa Leaflet.</div>';
        return;
    }

    if (!mapaLeafletAuditoria) {
        mapaLeafletAuditoria = L.map('mapaAuditoriaLocalizacoes', { zoomControl: true }).setView([-17.8, -39.9], 7);
        aplicarCamadaBaseLeaflet(L, tipoCamadaMapaAtual);
        camadaMarcadoresAuditoria = L.layerGroup().addTo(mapaLeafletAuditoria);
    } else {
        mapaLeafletAuditoria.invalidateSize();
        camadaMarcadoresAuditoria.clearLayers();
    }

    const pontosValidos = (pontosMapaAuditoria || []).filter(p => p.coordenadas && p.coordenadas.includes(','));
    if (contadorEl) contadorEl.innerText = `${pontosValidos.length} local(is) geolocalizado(s)`;

    if (pontosValidos.length === 0) return;

    const bounds = [];
    pontosValidos.forEach(p => {
        const partes = p.coordenadas.split(',').map(Number);
        if (partes.length < 2 || isNaN(partes[0]) || isNaN(partes[1])) return;
        const [lat, lng] = partes;
        bounds.push([lat, lng]);

        const raio = Math.min(28, Math.max(10, 8 + Math.sqrt(p.qtd || 1) * 3));
        const usuariosLista = Array.isArray(p.usuarios) ? p.usuarios.join(', ') : '-';
        const ultimo = p.ultimo_acesso ? new Date(p.ultimo_acesso).toLocaleString('pt-BR') : '-';
        const locEsc = escAudit(String(p.localizacao || ''));

        const circle = L.circleMarker([lat, lng], {
            radius: raio,
            fillColor: '#22d3ee',
            color: '#ffffff',
            weight: 2.5,
            opacity: 1,
            fillOpacity: 0.65
        }).addTo(camadaMarcadoresAuditoria);

        circle.bindPopup(`
            <div style="font-family: 'Segoe UI', sans-serif; min-width: 205px; color: #0f172a;">
                <strong style="font-size: 0.95rem;">${escAudit(p.localizacao || 'Localização')}</strong><br>
                <div style="margin: 6px 0; font-size: 0.82rem;">
                    <strong>Eventos:</strong> ${Number(p.qtd || 0)}<br>
                    <strong>Usuários:</strong> ${escAudit(usuariosLista)}<br>
                    <strong>Último acesso:</strong> ${escAudit(ultimo)}
                </div>
                <button onclick="filtrarRapidoPor('localizacao', '${locEsc}')" style="width:100%; background:#a855f7; color:#fff; border:none; padding:6px; border-radius:5px; font-weight:bold; cursor:pointer; font-size:0.78rem;">
                    Ver logs desta cidade
                </button>
            </div>
        `);
    });

    if (bounds.length === 1) mapaLeafletAuditoria.setView(bounds[0], 11);
    else if (bounds.length > 1) mapaLeafletAuditoria.fitBounds(bounds, { padding: [40, 40] });
}

// ----------------- FILTROS E BUSCA PRINCIPAL (FUSO LOCAL CORRIGIDO) -----------------
function obterParametrosFiltro() {
    const dataInicio = document.getElementById('filtroLogDataInicio')?.value || '';
    const dataFim = document.getElementById('filtroLogDataFim')?.value || '';
    const offset = obterOffsetLocalISO();
    let filialFiltro = document.getElementById('filtroLogFilial')?.value || '';

    if (window.currentUser && window.currentUser.role !== 'SuperAdmin' && window.currentUser.role !== 'Admin') {
        filialFiltro = window.currentUser.filial_id ? String(window.currentUser.filial_id) : '';
    }

    return {
        dataInicioIso: dataInicio ? `${dataInicio}T00:00:00${offset}` : null,
        dataFimIso: dataFim ? `${dataFim}T23:59:59${offset}` : null,
        filialId: filialFiltro ? Number(filialFiltro) : null,
        modulo: document.getElementById('filtroLogModulo')?.value || '',
        severidade: document.getElementById('filtroLogSeveridade')?.value || '',
        usuario: (document.getElementById('filtroLogUsuario')?.value || '').trim(),
        localizacao: (document.getElementById('filtroLogLocalizacao')?.value || '').trim(),
        termo: (document.getElementById('filtroLogDetalhe')?.value || '').trim(),
        tabela: filtroLinhaTempo.tabela,
        registroId: filtroLinhaTempo.registroId
    };
}

function aplicarFiltrosNaQuery(query, filtros) {
    if (window.currentUser && window.currentUser.role !== 'SuperAdmin' && window.currentUser.role !== 'Admin') {
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
    } else if (filtros.filialId) {
        query = query.eq('filial_id', filtros.filialId);
    }

    if (filtros.dataInicioIso) query = query.gte('data_hora', filtros.dataInicioIso);
    if (filtros.dataFimIso) query = query.lte('data_hora', filtros.dataFimIso);
    if (filtros.usuario) query = query.ilike('usuario', `%${filtros.usuario}%`);
    if (filtros.severidade) query = query.eq('severidade', filtros.severidade);
    if (filtros.localizacao) {
        const locSeg = filtros.localizacao.replace(/[,()]/g, ' ').trim();
        query = query.or(`localizacao.ilike.%${locSeg}%,uf.ilike.%${locSeg}%`);
    }
    if (filtros.modulo) {
        query = query.or(`modulo.eq.${filtros.modulo},acao.ilike.[${filtros.modulo}]%`);
    }
    if (filtros.tabela) query = query.eq('tabela_afetada', filtros.tabela);
    if (filtros.registroId) query = query.eq('registro_id', filtros.registroId);
    if (filtros.termo) {
        const seg = filtros.termo.replace(/[,()]/g, ' ').trim();
        query = query.or(
            `acao.ilike.%${seg}%,detalhes.ilike.%${seg}%,tabela_afetada.ilike.%${seg}%,registro_id.ilike.%${seg}%,ip_address.ilike.%${seg}%,localizacao.ilike.%${seg}%`
        );
    }
    return query;
}

window.buscarLogsAvancados = async function(pagina = 1) {
    const tbody = document.getElementById('tabelaLogsBody');
    const btn = document.getElementById('btnBuscarLogs');
    if (!tbody || !window.supabaseClient) return;

    paginaAtualLogs = pagina;
    const limite = Number(document.getElementById('selectLimitePagina')?.value || 50);
    const from = (paginaAtualLogs - 1) * limite;
    const to = from + limite - 1;
    const filtros = obterParametrosFiltro();

    destacarKpiSeveridade(filtros.severidade);

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Buscando...';
    }
    tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 25px; color: #a855f7;"><i class="fas fa-spinner fa-spin"></i> Consultando trilha de auditoria...</td></tr>';

    try {
        let query = window.supabaseClient
            .from('logs_exclusao')
            .select('id, data_hora, usuario, modulo, acao, detalhes, severidade, ip_address, localizacao, uf, coordenadas, dispositivo, filial_id, tabela_afetada, registro_id, filiais(nome)', { count: 'exact' })
            .order('data_hora', { ascending: false })
            .range(from, to);

        query = aplicarFiltrosNaQuery(query, filtros);

        const { data, count, error } = await query;
        if (error) throw error;

        todosLogsCarregados = data || [];
        totalRegistrosLogs = count || 0;

        renderizarTabelaLogs(todosLogsCarregados);
        atualizarPaginacaoUI(limite);

        await carregarIndicadoresERankings(filtros);
        if (abaAtualAuditoria === 'mapa') renderizarMapaAuditoria();

    } catch (e) {
        console.error('Erro ao consultar logs:', e);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao consultar registros: ${escAudit(e.message || 'verifique o SQL no Supabase')}</td></tr>`;
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-search"></i> Filtrar';
        }
    }
};

// ----------------- INDICADORES, RANKINGS, ANOMALIAS E MAPA -----------------
async function carregarIndicadoresERankings(filtros) {
    try {
        const { data, error } = await window.supabaseClient.rpc('get_auditoria_resumo', {
            p_data_inicio: filtros.dataInicioIso,
            p_data_fim: filtros.dataFimIso,
            p_filial_id: filtros.filialId,
            p_modulo: filtros.modulo || null,
            p_usuario: filtros.usuario || null,
            p_severidade: filtros.severidade || null,
            p_localizacao: filtros.localizacao || null,
            p_termo: filtros.termo || null,
            p_tabela: filtros.tabela || null,
            p_registro_id: filtros.registroId || null
        });

        if (!error && data && data.kpis) {
            atualizarKPIsDOM(data.kpis);
            pontosMapaAuditoria = data.pontos_mapa || [];
            topModulosCache = data.top_modulos || [];
            renderizarRanking('rankingModulosContainer', topModulosCache, '#a855f7', 'modulo');
            renderizarRanking('rankingUsuariosContainer', data.top_usuarios || [], '#38bdf8', 'usuario');
            renderizarRanking('rankingLocalizacoesContainer', data.top_localizacoes || [], '#22d3ee', 'localizacao');
            renderizarAnomalias(data.anomalias || []);
            return;
        }
    } catch (e) {}

    const locaisSet = new Set(todosLogsCarregados.map(l => l.localizacao).filter(Boolean));
    atualizarKPIsDOM({
        total: totalRegistrosLogs,
        total_info: todosLogsCarregados.filter(l => !l.severidade || l.severidade === 'Info').length,
        total_alerta: todosLogsCarregados.filter(l => l.severidade === 'Alerta').length,
        total_critico: todosLogsCarregados.filter(l => l.severidade === 'Crítico' || l.severidade === 'Critico').length,
        usuarios_unicos: new Set(todosLogsCarregados.map(l => l.usuario)).size,
        locais_unicos: locaisSet.size
    });

    const mapMod = {}, mapUsr = {}, mapLoc = {}, mapPontos = {};
    todosLogsCarregados.forEach(l => {
        const mod = extrairModulo(l);
        const usr = l.usuario || 'Sistema';
        const loc = l.localizacao || 'Não identificada';
        mapMod[mod] = (mapMod[mod] || 0) + 1;
        mapUsr[usr] = (mapUsr[usr] || 0) + 1;
        mapLoc[loc] = (mapLoc[loc] || 0) + 1;

        if (l.coordenadas && l.coordenadas.includes(',')) {
            if (!mapPontos[l.coordenadas]) {
                mapPontos[l.coordenadas] = { localizacao: loc, coordenadas: l.coordenadas, qtd: 0, usuarios: new Set(), ultimo_acesso: l.data_hora };
            }
            mapPontos[l.coordenadas].qtd++;
            mapPontos[l.coordenadas].usuarios.add(usr);
        }
    });

    pontosMapaAuditoria = Object.values(mapPontos).map(p => ({ ...p, usuarios: Array.from(p.usuarios) }));
    const toList = obj => Object.entries(obj).map(([nome, qtd]) => ({ nome, qtd })).sort((a, b) => b.qtd - a.qtd).slice(0, 10);
    topModulosCache = toList(mapMod);
    renderizarRanking('rankingModulosContainer', topModulosCache, '#a855f7', 'modulo');
    renderizarRanking('rankingUsuariosContainer', toList(mapUsr), '#38bdf8', 'usuario');
    renderizarRanking('rankingLocalizacoesContainer', toList(mapLoc), '#22d3ee', 'localizacao');
    renderizarAnomalias([]);
}

function atualizarKPIsDOM(k) {
    document.getElementById('kpiTotalEventos').innerText = (k.total || 0).toLocaleString('pt-BR');
    document.getElementById('kpiTotalInfo').innerText = (k.total_info || 0).toLocaleString('pt-BR');
    document.getElementById('kpiTotalAlertas').innerText = (k.total_alerta || 0).toLocaleString('pt-BR');
    document.getElementById('kpiTotalCriticos').innerText = (k.total_critico || 0).toLocaleString('pt-BR');
    document.getElementById('kpiUsuariosAtivos').innerText = (k.usuarios_unicos || 0).toLocaleString('pt-BR');
    document.getElementById('kpiLocaisUnicos').innerText = (k.locais_unicos || 0).toLocaleString('pt-BR');

    const badgeLixeira = document.getElementById('badgeLixeiraCount');
    if (badgeLixeira) {
        if (k.total_critico > 0) {
            badgeLixeira.innerText = k.total_critico;
            badgeLixeira.style.display = 'inline-block';
        } else {
            badgeLixeira.style.display = 'none';
        }
    }
}

function renderizarRanking(containerId, lista, cor, tipoFiltro) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!lista || lista.length === 0) {
        el.innerHTML = '<p style="color:#94a3b8; font-size:0.85rem;">Sem dados no período selecionado.</p>';
        return;
    }
    const max = lista[0].qtd || 1;
    el.innerHTML = lista.map(item => {
        const pct = Math.max(4, Math.round((item.qtd / max) * 100));
        const valorEsc = escAudit(String(item.nome));
        return `
            <div class="rank-item" title="Clique para filtrar por ${valorEsc}" onclick="filtrarRapidoPor('${tipoFiltro}', '${valorEsc}')">
                <div class="rank-head">
                    <span style="color:#e2e8f0; font-weight:600;">${valorEsc}</span>
                    <strong style="color:${cor};">${Number(item.qtd || 0).toLocaleString('pt-BR')}</strong>
                </div>
                <div class="rank-bar-bg">
                    <div class="rank-bar-fill" style="width:${pct}%; background:${cor};"></div>
                </div>
            </div>
        `;
    }).join('');
}

function renderizarAnomalias(lista) {
    const container = document.getElementById('listaAnomaliasContainer');
    const badge = document.getElementById('badgeAnomaliasCount');

    if (badge) {
        if (lista && lista.length > 0) {
            badge.innerText = lista.length;
            badge.style.display = 'inline-block';
        } else {
            badge.style.display = 'none';
        }
    }

    if (!container) return;
    if (!lista || lista.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 28px; text-align: center; color: #34d399;">
                <i class="fas fa-check-circle" style="font-size: 2rem; margin-bottom: 8px; display: block;"></i>
                <strong>Nenhuma anomalia detectada no período selecionado.</strong>
                <p style="color: #94a3b8; font-size: 0.85rem; margin: 4px 0 0 0;">Comportamento de acessos, PINs, assinaturas, horários e exclusões dentro do padrão esperado.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = lista.map(a => {
        let classe = '';
        let icone = 'fa-moon';
        const t = String(a.tipo || '');
        if (t.includes('Exclusões') || t.includes('Acesso Negado') || t.includes('Revogação')) {
            classe = 'critica';
            icone = t.includes('Revogação') ? 'fa-file-excel' : (t.includes('Acesso Negado') ? 'fa-user-lock' : 'fa-trash-alt');
        } else if (t.includes('Localizações')) {
            classe = 'geo';
            icone = 'fa-map-marked-alt';
        } else if (t.includes('PIN')) {
            classe = 'pin';
            icone = 'fa-key';
        }
        const usrEsc = escAudit(String(a.usuario || ''));

        return `
            <div class="anomaly-card ${classe}">
                <div class="anomaly-top">
                    <span class="anomaly-type"><i class="fas ${icone}"></i> ${escAudit(t)}</span>
                    <span style="font-size:0.8rem; color:#cbd5e1; font-weight:700;">${Number(a.qtd || 0)}x</span>
                </div>
                <strong style="color:#fff; font-size:1rem;"><i class="fas fa-user-circle" style="color:#38bdf8;"></i> ${usrEsc}</strong>
                <p style="margin:0; font-size:0.84rem; color:#94a3b8;">${escAudit(a.descricao)}</p>
                <button class="btn-investigar" onclick="filtrarRapidoPor('usuario', '${usrEsc}')">
                    <i class="fas fa-search"></i> Investigar logs deste usuário
                </button>
            </div>
        `;
    }).join('');
}

// ----------------- RENDERIZAÇÃO DA TABELA E PAGINAÇÃO -----------------
function extrairModulo(log) {
    if (log.modulo) return log.modulo;
    const match = (log.acao || '').match(/^\[([^\]]+)\]/);
    return match ? match[1] : 'Sistema';
}

function renderizarTabelaLogs(lista) {
    const tbody = document.getElementById('tabelaLogsBody');
    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #94a3b8; padding: 25px;">Nenhum registro encontrado para os filtros informados.</td></tr>';
        return;
    }

    const podeRestaurar = usuarioPodeRestaurarLixeira();

    tbody.innerHTML = lista.map(log => {
        const dataStr = log.data_hora ? new Date(log.data_hora).toLocaleString('pt-BR') : '-';

        let geoHtml = '<span style="color:#64748b; font-size:0.78rem;">Não identificada</span>';
        if (log.localizacao) {
            if (log.coordenadas) {
                geoHtml = `<a class="badge-geo" href="https://www.google.com/maps?q=${encodeURIComponent(log.coordenadas)}" target="_blank" rel="noopener" title="Abrir no Google Maps"><i class="fas fa-map-marker-alt"></i> ${escAudit(log.localizacao)}</a>`;
            } else {
                geoHtml = `<span class="badge-geo"><i class="fas fa-map-marker-alt"></i> ${escAudit(log.localizacao)}</span>`;
            }
        }
        const ipHtml = log.ip_address ? `<div style="font-size:0.71rem; color:#64748b; font-family:monospace; margin-top:3px;">IP: ${escAudit(log.ip_address)}</div>` : '';

        let sevClass = 'sev-info';
        const sev = log.severidade || 'Info';
        if (sev === 'Alerta') sevClass = 'sev-alerta';
        if (sev === 'Crítico' || sev === 'Critico') sevClass = 'sev-critico';

        const filialNome = log.filiais && log.filiais.nome ? log.filiais.nome : (log.filial_id ? `Filial #${log.filial_id}` : 'Global');
        const modNome = extrairModulo(log);
        const acaoLimpa = (log.acao || '-').replace(/^\[[^\]]+\]\s*/, '');
        const metaTabela = log.tabela_afetada ? `<span style="font-size:0.72rem; color:#64748b; margin-left:6px;">(${escAudit(log.tabela_afetada)}${log.registro_id ? ' #' + escAudit(log.registro_id) : ''})</span>` : '';

        let ferramentas = `<button class="btn-snapshot" title="Ver Raio-X (Antes/Depois)" onclick="verSnapshots(${Number(log.id)})"><i class="fas fa-eye"></i> Dados</button>`;
        if (podeRestaurar && (sev === 'Crítico' || sev === 'Critico') && log.tabela_afetada) {
            ferramentas += `<button class="btn-undo" title="Restaurar Registro (Exclusivo SuperAdmin / Permissão Excluir)" onclick="desfazerAcao(${Number(log.id)})"><i class="fas fa-undo"></i> Restaurar</button>`;
        }

        return `
            <tr>
                <td style="color: #94a3b8; font-family: monospace; font-size: 0.79rem;">${escAudit(dataStr)}</td>
                <td>${geoHtml}${ipHtml}</td>
                <td style="font-size: 0.81rem; color: #cbd5e1;">${escAudit(filialNome)}</td>
                <td><strong style="color: #38bdf8;"><i class="fas fa-user-circle"></i> ${escAudit(log.usuario || 'Sistema')}</strong></td>
                <td><span class="sev-badge ${sevClass}">${escAudit(sev)}</span></td>
                <td>
                    <span class="badge-mod">${escAudit(modNome)}</span>${metaTabela}<br>
                    <strong style="color: #fff;">${escAudit(acaoLimpa)}</strong><br>
                    <span style="color: #94a3b8; font-size: 0.8rem;">${escAudit(log.detalhes || '-')}</span>
                </td>
                <td style="text-align: right; white-space: nowrap;">${ferramentas}</td>
            </tr>
        `;
    }).join('');
}

function atualizarPaginacaoUI(limite) {
    const totalPaginas = Math.max(1, Math.ceil(totalRegistrosLogs / limite));
    const inicio = totalRegistrosLogs === 0 ? 0 : (paginaAtualLogs - 1) * limite + 1;
    const fim = Math.min(paginaAtualLogs * limite, totalRegistrosLogs);

    document.getElementById('paginacaoInfo').innerText = `Exibindo ${inicio}–${fim} de ${totalRegistrosLogs.toLocaleString('pt-BR')} registros`;
    document.getElementById('paginacaoAtual').innerText = `Página ${paginaAtualLogs} de ${totalPaginas}`;
    document.getElementById('btnPagAnterior').disabled = paginaAtualLogs <= 1;
    document.getElementById('btnPagProxima').disabled = paginaAtualLogs >= totalPaginas;
}

window.mudarPaginaLogs = function(delta) {
    const novaPagina = paginaAtualLogs + delta;
    if (novaPagina < 1) return;
    buscarLogsAvancados(novaPagina);
};

// ----------------- SNAPSHOT, DIFF VISUAL E LINHA DO TEMPO -----------------
window.verSnapshots = async function(logId) {
    const log = todosLogsCarregados.find(l => Number(l.id) === Number(logId));
    if (!log) return;

    const metaEl = document.getElementById('snapMetaInfo');
    metaEl.innerHTML = `
        <span><strong>ID Log:</strong> #${Number(log.id)}</span>
        <span><strong>Usuário:</strong> ${escAudit(log.usuario || 'Sistema')}</span>
        <span><strong>Data:</strong> ${escAudit(new Date(log.data_hora).toLocaleString('pt-BR'))}</span>
        <span><strong>Localização:</strong> ${escAudit(log.localizacao || 'Não identificada')}</span>
        <span><strong>IP:</strong> ${escAudit(log.ip_address || 'N/A')}</span>
        <span><strong>Tabela:</strong> ${escAudit(log.tabela_afetada || 'N/A')}</span>
        <span><strong>Registro ID:</strong> ${escAudit(log.registro_id || 'N/A')}</span>
        ${log.dispositivo ? `<span style="width:100%; color:#64748b; font-size:0.74rem;"><strong>Dispositivo:</strong> ${escAudit(log.dispositivo)}</span>` : ''}
    `;

    const actionsBar = document.getElementById('snapActionsBar');
    let actionsHtml = '';
    if (log.tabela_afetada && log.registro_id) {
        const tabEsc = escAudit(String(log.tabela_afetada));
        const idEsc = escAudit(String(log.registro_id));
        actionsHtml += `<button class="btn-timeline-item" onclick="abrirLinhaTempoRegistro('${tabEsc}', '${idEsc}')"><i class="fas fa-project-diagram"></i> Ver Linha do Tempo deste Registro</button>`;
    }
    if (log.coordenadas) {
        actionsHtml += `<a class="btn-map-link" href="https://www.google.com/maps?q=${encodeURIComponent(log.coordenadas)}" target="_blank" rel="noopener"><i class="fas fa-map-marker-alt"></i> Abrir no Google Maps</a>`;
    }
    actionsBar.innerHTML = actionsHtml;

    document.getElementById('snapDiffContainer').style.display = 'none';
    document.getElementById('snapAntes').innerText = 'Baixando snapshot...';
    document.getElementById('snapDepois').innerText = 'Baixando snapshot...';
    document.getElementById('modalSnapshot').style.display = 'flex';

    try {
        const { data, error } = await window.supabaseClient
            .from('logs_exclusao')
            .select('dados_anteriores, dados_novos')
            .eq('id', logId)
            .single();

        if (error) throw error;

        const antes = data.dados_anteriores;
        const depois = data.dados_novos;

        document.getElementById('snapAntes').innerText = antes ? JSON.stringify(antes, null, 2) : 'Nenhum dado anterior (Criação de registro).';
        document.getElementById('snapDepois').innerText = depois ? JSON.stringify(depois, null, 2) : 'Nenhum dado novo (Exclusão de registro).';

        if (antes && depois && typeof antes === 'object' && typeof depois === 'object') {
            const chaves = Array.from(new Set([...Object.keys(antes), ...Object.keys(depois)]));
            const alteracoes = chaves.filter(k => JSON.stringify(antes[k]) !== JSON.stringify(depois[k]));

            if (alteracoes.length > 0) {
                document.getElementById('snapDiffBody').innerHTML = alteracoes.map(k => `
                    <tr>
                        <td><strong>${escAudit(k)}</strong></td>
                        <td class="diff-old">${escAudit(antes[k] !== undefined ? JSON.stringify(antes[k]) : '—')}</td>
                        <td class="diff-new">${escAudit(depois[k] !== undefined ? JSON.stringify(depois[k]) : '—')}</td>
                    </tr>
                `).join('');
                document.getElementById('snapDiffContainer').style.display = 'block';
            }
        }
    } catch (e) {
        console.error(e);
        document.getElementById('snapAntes').innerText = 'Erro ao consultar snapshot.';
        document.getElementById('snapDepois').innerText = 'Erro ao consultar snapshot.';
    }
};

window.desfazerAcao = async function(logId) {
    if (!usuarioPodeRestaurarLixeira()) {
        notificarAudit('Apenas SuperAdmin ou usuários com permissão de exclusão na Auditoria podem restaurar registros.', 'error');
        return;
    }

    const log = todosLogsCarregados.find(l => Number(l.id) === Number(logId));
    if (!log || !log.tabela_afetada) return;

    const ok = typeof window.confirmarAcaoSGC === 'function'
        ? await window.confirmarAcaoSGC({
            titulo: 'Restaurar registro da lixeira?',
            texto: `Você está prestes a restaurar o registro #${log.registro_id || 'N/A'} na tabela "${log.tabela_afetada}".`,
            textoConfirmar: 'Sim, restaurar',
            textoCancelar: 'Cancelar',
            icone: 'warning',
            corConfirmar: '#10b981'
        })
        : confirm(`Restaurar registro #${log.registro_id || 'N/A'} na tabela [${log.tabela_afetada}]?`);

    if (!ok) return;

    try {
        const { data: logCompleto, error: errBusca } = await window.supabaseClient
            .from('logs_exclusao')
            .select('dados_anteriores')
            .eq('id', logId)
            .single();

        if (errBusca) throw errBusca;
        if (!logCompleto || !logCompleto.dados_anteriores) {
            notificarAudit('Não há snapshot anterior salvo para restauração neste log.', 'warning');
            return;
        }

        const payload = { ...logCompleto.dados_anteriores };
        const { error } = await window.supabaseClient.from(log.tabela_afetada).insert([payload]);
        if (error) throw error;

        await window.registrarLogAuditoria(
            'Tecnologia',
            'Restauração de Dados',
            `Restaurado registro #${log.registro_id || 'N/A'} na tabela ${log.tabela_afetada} (origem Log #${log.id}).`,
            'Alerta',
            null,
            payload,
            log.tabela_afetada,
            log.registro_id
        );

        notificarAudit('Registro restaurado da lixeira com sucesso!', 'success');
        await buscarLogsAvancados(paginaAtualLogs);
    } catch (e) {
        console.error(e);
        notificarAudit('Erro ao restaurar: o registro pode já existir ou possuir restrições de chave.', 'error');
    }
};

// ==================== EXPORTAÇÕES (EXCEL PÁGINA / EXCEL TUDO / PDF MONOCROMÁTICO) ====================
function mapearLinhasExcel(lista) {
    return lista.map(l => ({
        'ID': l.id,
        'Data/Hora': l.data_hora ? new Date(l.data_hora).toLocaleString('pt-BR') : '-',
        'Localização': l.localizacao || 'Não identificada',
        'IP': l.ip_address || 'N/A',
        'Filial': l.filiais ? l.filiais.nome : (l.filial_id || 'Global'),
        'Usuário': l.usuario || 'Sistema',
        'Módulo': extrairModulo(l),
        'Severidade': l.severidade || 'Info',
        'Ação': (l.acao || '-').replace(/^\[[^\]]+\]\s*/, ''),
        'Tabela': l.tabela_afetada || '-',
        'Registro ID': l.registro_id || '-',
        'Detalhes': l.detalhes || '-'
    }));
}

window.exportarAuditoriaExcel = function() {
    if (todosLogsCarregados.length === 0) { notificarAudit('Não há dados para exportar.', 'info'); return; }
    if (typeof XLSX === 'undefined') { notificarAudit('Biblioteca Excel (XLSX) não carregada.', 'error'); return; }

    const ws = XLSX.utils.json_to_sheet(mapearLinhasExcel(todosLogsCarregados));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Auditoria');
    XLSX.writeFile(wb, `Auditoria_Pagina_${formatarDataLocalYYYYMMDD(new Date())}.xlsx`);
};

window.exportarAuditoriaExcelTudo = async function() {
    if (!window.supabaseClient) return;
    if (typeof XLSX === 'undefined') { notificarAudit('Biblioteca Excel (XLSX) não carregada.', 'error'); return; }

    const btn = document.getElementById('btnExportarTudo');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Exportando...';
    }

    try {
        const filtros = obterParametrosFiltro();
        const maxRegistros = 5000;
        const tamanhoLote = 1000;
        let acumulado = [];

        for (let offset = 0; offset < maxRegistros; offset += tamanhoLote) {
            let query = window.supabaseClient
                .from('logs_exclusao')
                .select('id, data_hora, usuario, modulo, acao, detalhes, severidade, ip_address, localizacao, filial_id, tabela_afetada, registro_id, filiais(nome)')
                .order('data_hora', { ascending: false })
                .range(offset, offset + tamanhoLote - 1);

            query = aplicarFiltrosNaQuery(query, filtros);
            const { data, error } = await query;
            if (error) throw error;
            if (!data || data.length === 0) break;

            acumulado = acumulado.concat(data);
            if (data.length < tamanhoLote) break;
        }

        if (acumulado.length === 0) {
            notificarAudit('Nenhum registro encontrado para exportar.', 'info');
            return;
        }

        const ws = XLSX.utils.json_to_sheet(mapearLinhasExcel(acumulado));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Auditoria_Completa');
        XLSX.writeFile(wb, `Auditoria_Completa_${formatarDataLocalYYYYMMDD(new Date())}.xlsx`);
        notificarAudit(`${acumulado.length} registros exportados com sucesso!`, 'success');
    } catch (e) {
        console.error(e);
        notificarAudit('Erro ao exportar relatório completo.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-download"></i> Excel (Tudo)';
        }
    }
};

window.exportarAuditoriaPDF = function() {
    if (typeof window.jspdf === 'undefined') { notificarAudit('Biblioteca PDF não carregada.', 'error'); return; }
    if (todosLogsCarregados.length === 0) { notificarAudit('Não há dados para exportar.', 'info'); return; }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    const filtros = obterParametrosFiltro();
    const di = document.getElementById('filtroLogDataInicio')?.value || 'Início';
    const df = document.getElementById('filtroLogDataFim')?.value || 'Atual';
    const resumoFiltros = [
        `Período: ${di} até ${df}`,
        filtros.modulo ? `Módulo: ${filtros.modulo}` : null,
        filtros.severidade ? `Nível: ${filtros.severidade}` : null,
        filtros.usuario ? `Usuário: ${filtros.usuario}` : null,
        filtros.termo ? `Termo: ${filtros.termo}` : null
    ].filter(Boolean).join('  |  ');

    // Cabeçalho Corporativo Monocromático (Serranalog Florestal LTDA)
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.setFont(undefined, 'bold');
    doc.text('SERRANALOG FLORESTAL LTDA — RELATÓRIO DE AUDITORIA E RASTREABILIDADE', 14, 14);

    doc.setFontSize(8.5);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`CNPJ: 64.120.338/0001-60  |  Emitido em: ${new Date().toLocaleString('pt-BR')}  |  Página ${paginaAtualLogs} (${todosLogsCarregados.length} de ${totalRegistrosLogs} registros)`, 14, 19.5);
    doc.text(resumoFiltros, 14, 24);

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(14, 26.5, 283, 26.5);

    const tableCol = ['Data/Hora', 'Localização / IP', 'Filial', 'Usuário', 'Módulo', 'Nível', 'Ação', 'Detalhes'];
    const tableRows = todosLogsCarregados.map(l => [
        l.data_hora ? new Date(l.data_hora).toLocaleString('pt-BR') : '-',
        [l.localizacao || '-', l.ip_address || ''].filter(Boolean).join('\n'),
        l.filiais ? l.filiais.nome : (l.filial_id || 'Global'),
        l.usuario || 'Sistema',
        extrairModulo(l),
        l.severidade || 'Info',
        (l.acao || '-').replace(/^\[[^\]]+\]\s*/, ''),
        l.detalhes || '-'
    ]);

    doc.autoTable({
        head: [tableCol],
        body: tableRows,
        startY: 29,
        styles: { fontSize: 7.2, textColor: [15, 23, 42], lineColor: [203, 213, 225], lineWidth: 0.1 },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    doc.save(`Auditoria_Serranalog_${formatarDataLocalYYYYMMDD(new Date())}.pdf`);
};
