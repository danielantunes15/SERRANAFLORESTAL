// ==========================================
// js/configuracoes/utils.js - FUNÇÕES GERAIS, RBAC E FILIAIS
// ==========================================

const MOTORISTAS_EXCLUIDOS = [
    "KEVEN MELGACO DE JESUS", "GIVANILDO DA CONCEIÇÃO URSULINO", "DANILO TEIXEIRA SILVA",
    "LEANDRO LAFAIETE ALMEIDA", "LUIS CARLOS MENDES MUNIZ", "VALDIR ALVES",
    "JOSEMILDO SOARES DE SOUZA", "JULIO CESAR ALMEIDA NUNES", "DEYVISON DOS SANTOS CRUZ",
    "KLEITON MELGAÇO DA SILVA"
];

// ==================== CONVERSÃO DE TEMPO CENTRALIZADA ====================
function decimalParaTime(decimal) {
    if (!decimal || isNaN(decimal)) return '';
    const horas = Math.floor(decimal);
    const minutos = Math.round((decimal - horas) * 60);
    return `${horas.toString().padStart(2, '0')}:${minutos.toString().padStart(2, '0')}`;
}

function timeParaDecimal(timeStr) {
    if (!timeStr) return 0;
    const parts = String(timeStr).trim().split(':');
    if (parts.length < 2) {
        const num = parseFloat(String(timeStr).replace(',', '.'));
        return isNaN(num) ? 0 : num;
    }
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    return h + (m / 60);
}

window.decimalParaTime = decimalParaTime;
window.decimalParaTempo = decimalParaTime;
window.timeParaDecimal = timeParaDecimal;
window.tempoParaDecimal = timeParaDecimal;

// ==================== NOTIFICAÇÕES (TOAST / SWEETALERT2) ====================
window.notificarTorre = function(mensagem, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensagem, tipo);
        return;
    }
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'warning' ? 'warning' : (tipo === 'success' ? 'success' : 'info')),
            title: mensagem,
            showConfirmButton: false,
            timer: 3200,
            background: '#1e293b',
            color: '#f8fafc'
        });
        return;
    }
    alert(mensagem);
};

// ==================== RBAC (MATRIZ DE ACESSOS) ====================
window.verificarPermissaoTorre = function(acao) {
    const user = window.currentUser || window.usuarioLogado || null;
    if (!user) return false;

    if (user.role === 'SuperAdmin' || user.is_superadmin === true || user.superadmin === true) {
        return true;
    }

    const modulosIds = ['configuracoes_gerencial', 'configuracoes_torre', 'config_torre', 'configuracoes_monitoramento'];
    const checarFn = (fn) => {
        if (typeof fn !== 'function') return null;
        for (const modId of modulosIds) {
            const res = fn(modId, acao);
            if (typeof res === 'boolean') return res;
        }
        return null;
    };

    const r1 = checarFn(window.temPermissaoAcao);
    if (r1 !== null) return r1;
    const r2 = checarFn(window.podeExecutarAcao);
    if (r2 !== null) return r2;
    const r3 = checarFn(window.usuarioPodeAcao);
    if (r3 !== null) return r3;

    const mapaAcoes = window.permissoesAcoesUsuario || window.permissoesAcoesAtuais || user.permissoes_acoes || null;
    if (mapaAcoes && typeof mapaAcoes === 'object') {
        for (const modId of modulosIds) {
            if (mapaAcoes[modId] && typeof mapaAcoes[modId][acao] === 'boolean') {
                return !!mapaAcoes[modId][acao];
            }
        }
    }

    // Fallback seguro
    const roleNorm = String(user.role || '').toLowerCase();
    if (acao === 'excluir') {
        return roleNorm === 'superadmin' || roleNorm === 'admin' || roleNorm === 'gerente';
    }
    return true;
};

// ==================== MAPA DINÂMICO DE FILIAIS ====================
window._cacheMapaFiliaisTorre = null;

window.obterMapaFiliaisTorre = async function(forcar = false) {
    if (window._cacheMapaFiliaisTorre && !forcar) {
        return window._cacheMapaFiliaisTorre;
    }

    const mapaFallback = {
        '1': 'SUZANO - MUCURI',
        '5': 'BRACELL - LENÇÓIS PAULISTA',
        '6': 'VERACEL - EUNÁPOLIS',
        '7': 'SUZANO - LINHARES'
    };

    try {
        if (window.supabaseClient) {
            const { data, error } = await window.supabaseClient.from('filiais').select('id, nome');
            if (!error && Array.isArray(data) && data.length > 0) {
                const mapa = { ...mapaFallback };
                data.forEach(f => {
                    if (f && f.id !== undefined && f.id !== null) {
                        mapa[String(f.id)] = String(f.nome || `FILIAL ${f.id}`).toUpperCase();
                    }
                });
                window._cacheMapaFiliaisTorre = mapa;
                return mapa;
            }
        }
    } catch (e) {
        console.warn('Usando mapa padrão de filiais na Torre:', e);
    }

    window._cacheMapaFiliaisTorre = mapaFallback;
    return mapaFallback;
};

// ==================== PARSERS DE DATA E NÚMERO ====================
function parseDateTime(dateVal, timeVal) {
    if (dateVal === null || dateVal === undefined || dateVal === "") return null;
    let baseDate = null;
    if (typeof dateVal === 'number') {
        const dateInfo = XLSX.SSF.parse_date_code(dateVal);
        if (dateInfo) baseDate = new Date(dateInfo.y, dateInfo.m - 1, dateInfo.d);
    } else if (typeof dateVal === 'string') {
        const str = dateVal.trim();
        if (str.includes('/')) {
            const parts = str.split(' ')[0].split('/');
            if (parts.length >= 3) {
                let year = parseInt(parts[2], 10);
                if (year < 100) year += 2000;
                baseDate = new Date(year, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
            }
        } else if (str.includes('-')) {
            const parts = str.split(' ')[0].split('-');
            if (parts.length >= 3) {
                let year = parseInt(parts[0], 10) > 1000 ? parseInt(parts[0], 10) : parseInt(parts[2], 10);
                let month = parseInt(parts[1], 10) - 1;
                let day = parseInt(parts[0], 10) > 1000 ? parseInt(parts[2], 10) : parseInt(parts[0], 10);
                if (year < 100) year += 2000;
                baseDate = new Date(year, month, day);
            }
        } else {
            baseDate = new Date(str);
        }
    }
    if (!baseDate || isNaN(baseDate.getTime())) return null;

    let hours = 0, minutes = 0, seconds = 0;
    if (typeof timeVal === 'number') {
        let fraction = timeVal % 1;
        if (fraction < 0) fraction += 1;
        let totalSeconds = Math.round(fraction * 24 * 3600);
        hours = Math.floor(totalSeconds / 3600);
        totalSeconds %= 3600;
        minutes = Math.floor(totalSeconds / 60);
        seconds = totalSeconds % 60;
    } else if (typeof timeVal === 'string' && timeVal.trim() !== "") {
        const tParts = timeVal.trim().split(':');
        hours = parseInt(tParts[0], 10) || 0;
        minutes = parseInt(tParts[1], 10) || 0;
        seconds = parseInt(tParts[2], 10) || 0;
    }
    baseDate.setHours(hours, minutes, seconds, 0);
    return baseDate;
}

function normalizeStr(str) {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function parsePtBrNumber(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return val;
    let str = String(val).replace(/\./g, '').replace(',', '.');
    return parseFloat(str) || 0;
}

function calcHoursDiff(dtStart, hrStart, dtEnd, hrEnd) {
    const isValidTime = (t) => {
        if (t === null || t === undefined || t === "") return false;
        if (typeof t === 'number') return true;
        const str = String(t).trim();
        if (str === '-' || str.toUpperCase() === 'NULL') return false;
        return true;
    };

    if (!isValidTime(hrStart) || !isValidTime(hrEnd)) {
        return null;
    }

    let dS = dtStart;
    let dE = dtEnd;

    if ((dE === null || dE === undefined || dE === '' || dE === '-') && dS) dE = dS;
    if ((dS === null || dS === undefined || dS === '' || dS === '-') && dE) dS = dE;

    const s = parseDateTime(dS, hrStart);
    const e = parseDateTime(dE, hrEnd);

    if (!s || !e) return null;

    let diffH = (e.getTime() - s.getTime()) / (1000 * 3600);

    if (diffH < 0 && diffH >= -24) {
        diffH += 24;
    }

    if (diffH < 0) {
        return null;
    }

    return diffH;
}