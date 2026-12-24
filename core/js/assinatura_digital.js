// ==================== core/js/assinatura_digital.js ====================
// Motor Global de Assinatura Digital Auditável (Fase 3.5)
// Responsabilidades:
// - SHA-256 determinístico, Upload Storage, Carimbo Estilizado, Limpeza de Fundo PNG
// - RPCs de Status, Pendências, Assinatura, Verificação e Revogação
// - Modal reutilizável window.solicitarAssinaturaDigital(...)
// - Impressão de comprovante e bloco corporativo monocromático (sem verde vibrante)

(function() {
    let ipClienteCache = null;

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function notificar(msg, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(msg, tipo);
        } else if (typeof window.notificarConfig === 'function') {
            window.notificarConfig(msg, tipo);
        } else {
            alert(msg);
        }
    }

    function formatarDataHoraBR(isoStr) {
        if (!isoStr) return '-';
        try {
            return new Date(isoStr).toLocaleString('pt-BR', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            });
        } catch (e) {
            return String(isoStr);
        }
    }

    function canonicalizarObjeto(val) {
        if (val === null || val === undefined) return null;
        if (Array.isArray(val)) return val.map(canonicalizarObjeto);
        if (typeof val === 'object') {
            const out = {};
            Object.keys(val).sort().forEach(k => {
                if (val[k] !== undefined) out[k] = canonicalizarObjeto(val[k]);
            });
            return out;
        }
        return val;
    }

    window.sgcEscHtmlAssinatura = esc;
    window.sgcFormatarDataHoraBR = formatarDataHoraBR;

    window.gerarHashDocumentoSHA256 = async function(payload) {
        const texto = typeof payload === 'string'
            ? payload
            : JSON.stringify(canonicalizarObjeto(payload || {}));
        const bytes = new TextEncoder().encode(texto);
        const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(hashBuf))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('');
    };

    window.obterIpClienteAssinatura = async function() {
        if (ipClienteCache) return ipClienteCache;
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 1800);
            const res = await fetch('https://api.ipify.org?format=json', { signal: ctrl.signal });
            clearTimeout(timer);
            const json = await res.json();
            if (json && json.ip) ipClienteCache = json.ip;
        } catch (e) {}
        return ipClienteCache;
    };

    function dataUrlParaBlob(dataUrl) {
        const partes = dataUrl.split(',');
        const mime = partes[0].match(/:(.*?);/)[1];
        const bin = atob(partes[1]);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime });
    }

    window.enviarRubricaParaStorage = async function(userId, dataUrlPng) {
        try {
            if (!window.supabaseClient) return dataUrlPng;
            const blob = dataUrlParaBlob(dataUrlPng);
            const caminho = `perfis/user_${userId}_${Date.now()}.png`;
            const { error } = await window.supabaseClient.storage
                .from('assinaturas')
                .upload(caminho, blob, { contentType: 'image/png', upsert: true });

            if (error) {
                console.warn('[ASSINATURA] Fallback DataURL (upload Storage falhou):', error.message || error);
                return dataUrlPng;
            }
            const { data: pub } = window.supabaseClient.storage
                .from('assinaturas')
                .getPublicUrl(caminho);
            return (pub && pub.publicUrl) ? pub.publicUrl : dataUrlPng;
        } catch (e) {
            console.warn('[ASSINATURA] Fallback DataURL:', e);
            return dataUrlPng;
        }
    };

    // ==================== GERADOR DE CARIMBO ESTILIZADO + LIMPEZA DE IMAGEM UPLOAD ====================
    window.ESTILOS_CARIMBO_ASSINATURA = [
        { id: 'elegante',   label: 'Elegante',    font: 'italic 46px "Great Vibes", "Brush Script MT", cursive' },
        { id: 'manuscrita', label: 'Manuscrita',  font: '600 42px "Dancing Script", "Segoe Script", cursive' },
        { id: 'executiva',  label: 'Executiva',   font: '600 44px "Caveat", "Comic Sans MS", cursive' }
    ];

    window.gerarRubricaCarimboPNG = function(textoNome, estiloId = 'elegante') {
        const estilos = window.ESTILOS_CARIMBO_ASSINATURA;
        const estilo = estilos.find(e => e.id === estiloId) || estilos[0];
        const textoLimpo = String(textoNome || 'Assinatura')
            .trim()
            .toLowerCase()
            .replace(/\b\w/g, l => l.toUpperCase());

        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        let fontSize = 50;
        const buildFont = (sz) => estilo.font.replace(/\d+px/, `${sz}px`);
        ctx.font = buildFont(fontSize);
        while (ctx.measureText(textoLimpo).width > 580 && fontSize > 24) {
            fontSize -= 2;
            ctx.font = buildFont(fontSize);
        }

        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(textoLimpo, canvas.width / 2, 86);

        // Traço sutil manuscrito abaixo do nome
        const larguraTexto = Math.min(ctx.measureText(textoLimpo).width * 0.85, 420);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo((canvas.width - larguraTexto) / 2, 128);
        ctx.quadraticCurveTo(canvas.width / 2, 120, (canvas.width + larguraTexto) / 2, 126);
        ctx.stroke();

        return canvas.toDataURL('image/png');
    };

    window.processarUploadRubricaParaPNG = function(file, removerFundoBranco = true) {
        return new Promise((resolve, reject) => {
            if (!file) { reject(new Error('Nenhum arquivo selecionado.')); return; }
            if (!file.type.startsWith('image/')) { reject(new Error('Selecione uma imagem PNG ou JPG.')); return; }
            if (file.size > 4 * 1024 * 1024) { reject(new Error('A imagem deve ter no máximo 4 MB.')); return; }

            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    const maxW = 640, maxH = 200;
                    const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
                    const w = Math.max(1, Math.round(img.width * ratio));
                    const h = Math.max(1, Math.round(img.height * ratio));

                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);

                    if (removerFundoBranco) {
                        const imgData = ctx.getImageData(0, 0, w, h);
                        const d = imgData.data;
                        for (let i = 0; i < d.length; i += 4) {
                            const r = d[i], g = d[i + 1], b = d[i + 2];
                            const lum = (r + g + b) / 3;
                            if (lum > 228 && Math.abs(r - g) < 25 && Math.abs(g - b) < 25) {
                                d[i + 3] = 0;
                            } else if (lum > 185 && Math.abs(r - g) < 25 && Math.abs(g - b) < 25) {
                                d[i + 3] = Math.round(((228 - lum) / 43) * d[i + 3]);
                            }
                        }
                        ctx.putImageData(imgData, 0, 0);
                    }
                    resolve(canvas.toDataURL('image/png'));
                };
                img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
                img.src = reader.result;
            };
            reader.onerror = () => reject(new Error('Erro ao ler o arquivo.'));
            reader.readAsDataURL(file);
        });
    };

    // ==================== PAD DE DESENHO REUTILIZÁVEL (MOUSE + TOUCH) ====================
    window.criarPadAssinaturaCanvas = function(canvas) {
        const ctx = canvas.getContext('2d');
        const ratio = Math.max(window.devicePixelRatio || 1, 1);
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(rect.width || 560, 260);
        const h = Math.max(rect.height || 160, 130);

        canvas.width = w * ratio;
        canvas.height = h * ratio;
        ctx.scale(ratio, ratio);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#0f172a';

        let desenhando = false;
        let tracouAlgo = false;
        const historico = [];

        const getPos = (ev) => {
            const r = canvas.getBoundingClientRect();
            const pt = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
            return { x: pt.clientX - r.left, y: pt.clientY - r.top };
        };

        const iniciar = (ev) => {
            ev.preventDefault();
            desenhando = true;
            historico.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
            if (historico.length > 20) historico.shift();
            const p = getPos(ev);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + 0.1, p.y + 0.1);
            ctx.stroke();
            tracouAlgo = true;
        };

        const mover = (ev) => {
            if (!desenhando) return;
            ev.preventDefault();
            const p = getPos(ev);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        };

        const parar = () => {
            if (!desenhando) return;
            desenhando = false;
            ctx.closePath();
        };

        canvas.addEventListener('pointerdown', iniciar);
        canvas.addEventListener('pointermove', mover);
        window.addEventListener('pointerup', parar);

        return {
            limpar() {
                ctx.clearRect(0, 0, w, h);
                historico.length = 0;
                tracouAlgo = false;
            },
            desfazer() {
                if (historico.length === 0) return;
                const anterior = historico.pop();
                ctx.putImageData(anterior, 0, 0);
                if (historico.length === 0) tracouAlgo = false;
            },
            temDesenho() {
                return tracouAlgo;
            },
            exportarPNG() {
                return canvas.toDataURL('image/png');
            },
            destruir() {
                window.removeEventListener('pointerup', parar);
            }
        };
    };

    // ==================== CONSULTAS DE STATUS, PENDÊNCIAS E VERIFICAÇÃO ====================
    function obterFilialContextoAtivaAssinatura() {
        if (!window.currentUser) return null;
        const raw = window.currentUser.filial_id;
        if (raw === null || raw === undefined || raw === '' || raw === 'CENTRAL') return null;
        const n = parseInt(String(raw), 10);
        return isNaN(n) ? null : n;
    }

    window.obterStatusAssinaturaUsuario = async function(userId = null) {
        const uid = userId || (window.currentUser ? window.currentUser.id : null);
        if (!uid || !window.supabaseClient) return null;
        const filialCtx = obterFilialContextoAtivaAssinatura();
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_status_assinatura_usuario', {
                p_usuario_id: Number(uid),
                p_filial_contexto: filialCtx
            });
            if (error) {
                // Fallback caso a RPC ainda esteja na assinatura antiga de 1 parâmetro
                const fb = await window.supabaseClient.rpc('sgc_status_assinatura_usuario', {
                    p_usuario_id: Number(uid)
                });
                if (fb.error) throw fb.error;
                return fb.data || null;
            }
            return data || null;
        } catch (e) {
            console.warn('[ASSINATURA] Erro ao consultar status:', e.message || e);
            return null;
        }
    };

    window.usuarioPossuiPermissaoAssinarEmAlgumModulo = function() {
        if (!window.currentUser) return false;
        if (window.currentUser.role === 'SuperAdmin' || window.currentUser.role === 'Admin' || window.currentUser.filial_base_id === null) {
            return true;
        }
        const mapa = window.__permissoesEfetivasUsuario || {};
        return Object.values(mapa).some(regra => regra && regra.ver && regra.assinar);
    };

    window.atualizarIndicadorAssinaturaHeader = async function() {
        const dot = document.getElementById('sgcAssinaturaHeaderDot');
        const pendBadge = document.getElementById('sgcAssinaturaPendBadge');
        const btn = document.getElementById('btnMinhaAssinaturaHeader');
        if (!btn || !window.currentUser) return null;

        const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
        if (!status || !status.ok) return null;

        const pendentes = Number(status.pendentes_assinatura || 0);
        const pronta = !!(status.possui_pin && (status.cadastro_validado || (status.is_superadmin && status.cpf_valido)));

        if (pendBadge) {
            if (pendentes > 0) {
                pendBadge.textContent = pendentes > 9 ? '9+' : String(pendentes);
                pendBadge.style.display = 'inline-flex';
                if (dot) dot.style.display = 'none';
            } else {
                pendBadge.style.display = 'none';
                if (dot) {
                    dot.style.display = 'block';
                    dot.classList.toggle('pronta', pronta);
                }
            }
        } else if (dot) {
            dot.classList.toggle('pronta', pronta);
        }

        const elInitial = document.getElementById('userInitial');
        if (elInitial && elInitial.querySelector('i')) {
            const baseNome = String(window.currentUser.nome_completo || window.currentUser.username || 'U').trim();
            const partes = baseNome.split(/[\s._-]+/).filter(Boolean);
            elInitial.textContent = partes.length >= 2
                ? (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
                : baseNome.slice(0, 2).toUpperCase();
        }

        const tooltip = pendentes > 0
            ? `Menu da conta (${pendentes} documento(s) pendente(s) de assinatura)`
            : (pronta
                ? 'Menu da conta — Assinatura digital pronta'
                : 'Menu da conta — Perfil, senha e assinatura (PIN pendente)');
        btn.title = tooltip;

        const btnNome = document.getElementById('btnUserNamePerfil');
        if (btnNome) btnNome.title = tooltip;

        const elMenuNome = document.getElementById('sgcMenuUserNome');
        if (elMenuNome) elMenuNome.textContent = status.nome_completo || status.username || 'Usuário';

        const elMenuStatus = document.getElementById('sgcMenuUserStatus');
        if (elMenuStatus) {
            elMenuStatus.classList.remove('pronta', 'alerta');
            if (pendentes > 0) {
                elMenuStatus.classList.add('alerta');
                elMenuStatus.textContent = `${pendentes} documento(s) aguardando assinatura`;
            } else if (pronta) {
                elMenuStatus.classList.add('pronta');
                elMenuStatus.textContent = 'Assinatura digital configurada e pronta';
            } else if (!status.possui_pin) {
                elMenuStatus.textContent = 'PIN de 6 dígitos ainda não configurado';
            } else {
                elMenuStatus.textContent = 'Validação cadastral (RH/CPF) pendente';
            }
        }

        const elMenuBadgePin = document.getElementById('sgcMenuBadgePin');
        if (elMenuBadgePin) {
            elMenuBadgePin.classList.remove('warn', 'ok');
            if (pronta) {
                elMenuBadgePin.classList.add('ok');
                elMenuBadgePin.textContent = 'Pronta';
            } else {
                elMenuBadgePin.classList.add('warn');
                elMenuBadgePin.textContent = status.possui_pin ? 'Validar RH' : 'Pendente';
            }
        }

        const elMenuBadgePend = document.getElementById('sgcMenuBadgePend');
        if (elMenuBadgePend) {
            if (pendentes > 0) {
                elMenuBadgePend.textContent = pendentes > 9 ? '9+' : String(pendentes);
                elMenuBadgePend.style.display = 'inline-flex';
            } else {
                elMenuBadgePend.style.display = 'none';
            }
        }

        window.currentUser.possui_pin_assinatura = !!status.possui_pin;
        window.currentUser.assinatura_url = status.assinatura_url || null;
        window.currentUser.cadastro_validado = !!status.cadastro_validado;
        window.currentUser.pendentes_assinatura = pendentes;
        try { localStorage.setItem('ccol_user_session', JSON.stringify(window.currentUser)); } catch (e) {}

        if (window.__paginaAtualSGC === 'home' && typeof window.atualizarLembreteAssinaturaHome === 'function') {
            window.atualizarLembreteAssinaturaHome(status);
        }
        return status;
    };

    window.obterPendenciasAssinaturaUsuario = async function(userId = null) {
        const uid = userId || (window.currentUser ? window.currentUser.id : null);
        if (!uid || !window.supabaseClient) return [];
        const filialCtx = obterFilialContextoAtivaAssinatura();
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_listar_pendencias_usuario', {
                p_usuario_id: Number(uid),
                p_filial_contexto: filialCtx
            });
            if (!error && data && data.ok && Array.isArray(data.pendencias)) {
                return data.pendencias;
            }
        } catch (eRpc) {
            console.warn('[ASSINATURA] Fallback para tabela assinaturas_pendencias:', eRpc.message || eRpc);
        }

        try {
            const { data, error } = await window.supabaseClient
                .from('assinaturas_pendencias')
                .select('*')
                .eq('usuario_id', Number(uid))
                .eq('status', 'PENDENTE')
                .order('criado_em', { ascending: false });
            if (error) throw error;
            return data || [];
        } catch (e) {
            console.warn('[ASSINATURA] Erro ao buscar pendências:', e.message || e);
            return [];
        }
    };

    window.abrirDocumentoPendenteNoModulo = async function(pend) {
        if (!pend) return;
        const modalPerfil = document.getElementById('sgcModalMinhaAssinatura');
        if (modalPerfil) modalPerfil.remove();

        const moduloAlvo = String(pend.modulo_id || '').trim();
        if (moduloAlvo && window.__paginaAtualSGC !== moduloAlvo && typeof window.navegarPara === 'function') {
            await window.navegarPara(moduloAlvo);
        }

        const docTipo = String(pend.documento_tipo || '').toUpperCase();
        if (docTipo === 'ORDEM_COMPRA' && typeof window.abrirFichaOc === 'function') {
            setTimeout(() => {
                window.abrirFichaOc(Number(pend.documento_id));
            }, 220);
        } else if (docTipo === 'ADVERTENCIA' && typeof window.abrirFichaAdvertenciaRH === 'function') {
            setTimeout(() => {
                window.abrirFichaAdvertenciaRH(Number(pend.documento_id));
            }, 240);
        }
    };

    // Helper para qualquer módulo enviar um documento para a caixa "Pendentes" de um usuário
    window.criarPendenciaAssinatura = async function(opcoes = {}) {
        if (!window.supabaseClient) return { ok: false, erro: 'Supabase indisponível.' };
        try {
            const payload = {
                usuario_id: Number(opcoes.usuarioId),
                filial_id: opcoes.filialId !== undefined ? opcoes.filialId : (window.currentUser ? window.currentUser.filial_id : null),
                modulo_id: String(opcoes.moduloId || '').trim(),
                documento_tipo: String(opcoes.documentoTipo || '').trim().toUpperCase(),
                documento_id: String(opcoes.documentoId || '').trim(),
                papel_assinante: String(opcoes.papelAssinante || 'RESPONSAVEL').trim().toUpperCase(),
                titulo_documento: String(opcoes.tituloDocumento || `${opcoes.documentoTipo} #${opcoes.documentoId}`),
                resumo_dados: opcoes.resumoDados || {},
                payload_oficial: opcoes.payloadOficial || opcoes.resumoDados || {},
                status: 'PENDENTE',
                criado_por: window.currentUser ? window.currentUser.username : 'SISTEMA'
            };
            const { data, error } = await window.supabaseClient
                .from('assinaturas_pendencias')
                .insert([payload])
                .select()
                .maybeSingle();
            if (error) throw error;
            return { ok: true, pendencia: data };
        } catch (e) {
            console.error('[ASSINATURA] Erro ao criar pendência:', e);
            return { ok: false, erro: e.message || e };
        }
    };

    window.obterAssinaturasDocumento = async function(documentoTipo, documentoId, incluirRevogadas = false) {
        if (!window.supabaseClient || !documentoTipo || !documentoId) return [];
        try {
            let q = window.supabaseClient
                .from('assinaturas_digitais')
                .select('id, codigo_verificacao, documento_tipo, documento_id, modulo_id, papel_assinante, usuario_id, username, nome_assinante, cpf_assinante, cargo_na_data, rubrica_url, hash_documento_sha256, assinado_em, revogada, motivo_revogacao, revogada_por, revogada_em')
                .eq('documento_tipo', String(documentoTipo).toUpperCase())
                .eq('documento_id', String(documentoId))
                .order('assinado_em', { ascending: true });

            if (!incluirRevogadas) q = q.eq('revogada', false);
            const { data, error } = await q;
            if (error) throw error;
            return (data || []).map(a => ({
                ...a,
                cpf_mascarado: a.cpf_assinante && a.cpf_assinante.length === 11
                    ? `***.${a.cpf_assinante.slice(3, 6)}.${a.cpf_assinante.slice(6, 9)}-**`
                    : ''
            }));
        } catch (e) {
            console.error('[ASSINATURA] Erro ao buscar assinaturas do documento:', e);
            return [];
        }
    };

    window.verificarCodigoAssinatura = async function(codigo) {
        if (!window.supabaseClient) return { ok: false, encontrada: false, erro: 'Cliente Supabase indisponível.' };
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_verificar_assinatura', {
                p_codigo: String(codigo || '').trim()
            });
            if (error) throw error;
            return data;
        } catch (e) {
            console.error('[ASSINATURA] Erro ao verificar código:', e);
            return { ok: false, encontrada: false, erro: e.message || 'Erro ao consultar código.' };
        }
    };

    window.revogarAssinaturaDigital = async function(assinaturaId, motivo) {
        if (!window.supabaseClient || !window.currentUser) return { ok: false, erro: 'Sessão inválida.' };
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_revogar_assinatura', {
                p_admin_id: Number(window.currentUser.id),
                p_assinatura_id: Number(assinaturaId),
                p_motivo: String(motivo || '').trim()
            });
            if (error) throw error;
            return data;
        } catch (e) {
            return { ok: false, erro: e.message || 'Erro ao revogar assinatura.' };
        }
    };

    // ==================== IMPRESSÃO MONOCROMÁTICA CORPORATIVA (SEM VERDE VIBRANTE) ====================
    window.renderizarBlocoAssinaturasImpressao = function(assinaturas, opcoes = {}) {
        const lista = Array.isArray(assinaturas) ? assinaturas.filter(a => !a.revogada) : [];
        if (lista.length === 0) return '';

        const titulo = opcoes.titulo || 'ASSINATURAS DIGITAIS AUDITADAS (SGC SERRANALOG)';
        const cards = lista.map(a => {
            const cpfMasc = a.cpf_mascarado || (a.cpf_assinante && a.cpf_assinante.length === 11
                ? `***.${a.cpf_assinante.slice(3, 6)}.${a.cpf_assinante.slice(6, 9)}-**`
                : '');
            const rubricaHtml = a.rubrica_url
                ? `<img src="${esc(a.rubrica_url)}" alt="Assinatura">`
                : `<span style="font-size:11px; color:#475569; font-style:italic;">Assinado eletronicamente via PIN pessoal</span>`;

            return `
                <div class="sgc-assinatura-print-card">
                    <div class="sgc-assinatura-print-rubrica">${rubricaHtml}</div>
                    <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:#0f172a;">${esc(a.nome_assinante)}</div>
                    <div style="font-size:10px; color:#334155;">${esc(a.cargo_na_data || '')}${a.papel_assinante ? ` • ${esc(a.papel_assinante)}` : ''}</div>
                    <div style="font-size:9.5px; color:#475569; margin-top:2px;">CPF: ${esc(cpfMasc)} • Em: ${esc(formatarDataHoraBR(a.assinado_em))}</div>
                    <div style="font-size:9px; color:#334155; font-family:monospace; margin-top:4px; padding-top:4px; border-top:1px dashed #cbd5e1;">
                        Cód: <strong>${esc(a.codigo_verificacao)}</strong><br>
                        SHA-256: ${esc(String(a.hash_documento_sha256 || '').slice(0, 24))}...
                    </div>
                </div>`;
        }).join('');

        return `
            <div class="sgc-assinaturas-print-wrapper">
                <div style="font-size:10.5px; font-weight:800; letter-spacing:0.6px; text-transform:uppercase; color:#0f172a;">
                    ${esc(titulo)}
                </div>
                <div class="sgc-assinaturas-print-grid">${cards}</div>
                <div style="margin-top:8px; font-size:9px; color:#475569;">
                    Autenticidade verificável no SGC (Meu Perfil → Validar Documento) mediante código acima. Assinatura eletrônica avançada (Lei nº 14.063/2020).
                </div>
            </div>`;
    };

    window.imprimirComprovanteAssinaturaDigital = function(assinatura) {
        if (!assinatura) return;
        const win = window.open('', '_blank', 'width=820,height=680');
        if (!win) {
            notificar('Permita pop-ups no navegador para imprimir o comprovante.', 'warning');
            return;
        }

        const cpfMasc = assinatura.cpf_mascarado || (assinatura.cpf_assinante && assinatura.cpf_assinante.length === 11
            ? `***.${assinatura.cpf_assinante.slice(3, 6)}.${assinatura.cpf_assinante.slice(6, 9)}-**`
            : '-');
        const statusTxt = assinatura.revogada ? 'ASSINATURA REVOGADA' : 'ASSINATURA DIGITAL VÁLIDA E AUTÊNTICA';
        const resumoEntries = assinatura.payload_resumo && typeof assinatura.payload_resumo === 'object'
            ? Object.entries(assinatura.payload_resumo)
            : [];

        const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Comprovante de Assinatura - ${esc(assinatura.codigo_verificacao)}</title>
<style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; background: #ffffff; margin: 28px; line-height: 1.45; }
    .header { border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
    .header h1 { margin: 0; font-size: 16px; letter-spacing: 0.5px; text-transform: uppercase; }
    .header p { margin: 3px 0 0; font-size: 11px; color: #4b5563; }
    .status-bar { border: 1.5px solid #111827; padding: 10px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
    .status-bar strong { font-size: 13px; letter-spacing: 0.4px; }
    .code { font-family: monospace; font-size: 13px; font-weight: 700; }
    .grid { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
    .grid td { border: 1px solid #9ca3af; padding: 8px 10px; vertical-align: top; }
    .grid td.lbl { width: 26%; font-weight: 700; background: #f3f4f6; text-transform: uppercase; font-size: 10.5px; color: #374151; }
    .rubrica-box { border: 1px solid #9ca3af; padding: 14px; text-align: center; margin-bottom: 16px; }
    .rubrica-box img { max-height: 76px; max-width: 100%; object-fit: contain; filter: grayscale(100%) contrast(125%); }
    .hash-box { border: 1px solid #9ca3af; background: #f9fafb; padding: 10px 12px; font-family: monospace; font-size: 11px; word-break: break-all; margin-bottom: 16px; }
    .revog-box { border: 1.5px dashed #111827; padding: 10px 12px; margin-bottom: 16px; font-size: 11.5px; }
    .footer { border-top: 1px solid #9ca3af; padding-top: 10px; font-size: 10px; color: #4b5563; }
    @media print { body { margin: 14mm; } }
</style>
</head>
<body>
    <div class="header">
        <div>
            <h1>Serranalog Florestal LTDA — Comprovante de Assinatura Digital</h1>
            <p>Sistema de Gestão Corporativo (SGC) • Trilha Auditável Imutável</p>
        </div>
        <div style="font-size:10.5px; color:#374151;">Emitido em: ${esc(new Date().toLocaleString('pt-BR'))}</div>
    </div>

    <div class="status-bar">
        <strong>${esc(statusTxt)}</strong>
        <span class="code">${esc(assinatura.codigo_verificacao)}</span>
    </div>

    <table class="grid">
        <tr><td class="lbl">Assinante</td><td><strong>${esc(assinatura.nome_assinante)}</strong> (${esc(assinatura.username || '-')})</td></tr>
        <tr><td class="lbl">CPF (Mascarado)</td><td>${esc(cpfMasc)}</td></tr>
        <tr><td class="lbl">Cargo / Papel na Data</td><td>${esc(assinatura.cargo_na_data || '-')} • ${esc(assinatura.papel_assinante || '-')}</td></tr>
        <tr><td class="lbl">Filial</td><td>${esc(assinatura.filial_nome || 'Corporativo')}</td></tr>
        <tr><td class="lbl">Documento / Módulo</td><td>${esc(assinatura.documento_tipo)} #${esc(assinatura.documento_id)} (${esc(assinatura.modulo_id || '-')})</td></tr>
        <tr><td class="lbl">Data e Hora (Servidor)</td><td>${esc(formatarDataHoraBR(assinatura.assinado_em))}</td></tr>
        ${resumoEntries.length > 0 ? `<tr><td class="lbl">Resumo do Documento</td><td>${resumoEntries.map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join(' &nbsp;|&nbsp; ')}</td></tr>` : ''}
    </table>

    ${assinatura.rubrica_url ? `
        <div class="rubrica-box">
            <div style="font-size:10px; text-transform:uppercase; color:#4b5563; margin-bottom:8px; font-weight:700;">Rubrica Manuscrita Registrada</div>
            <img src="${esc(assinatura.rubrica_url)}" alt="Rubrica">
        </div>
    ` : ''}

    <div class="hash-box">
        <div style="font-family:Arial,sans-serif; font-size:10px; text-transform:uppercase; color:#374151; font-weight:700; margin-bottom:4px;">Hash Criptográfico de Integridade (SHA-256)</div>
        ${esc(assinatura.hash_documento_sha256 || '-')}
    </div>

    ${assinatura.revogada ? `
        <div class="revog-box">
            <strong>REGISTRO DE REVOGAÇÃO:</strong> Revogada por ${esc(assinatura.revogada_por || '-')} em ${esc(formatarDataHoraBR(assinatura.revogada_em))}.<br>
            <strong>Motivo:</strong> ${esc(assinatura.motivo_revogacao || '-')}
        </div>
    ` : ''}

    <div class="footer">
        Este comprovante atesta que o documento acima foi assinado eletronicamente no SGC mediante autenticação individual e PIN pessoal intransferível, em conformidade com a Lei nº 14.063/2020 (Assinatura Eletrônica Avançada). Para verificar a autenticidade, informe o código <strong>${esc(assinatura.codigo_verificacao)}</strong> no validador do SGC.
    </div>
    <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

        win.document.open();
        win.document.write(html);
        win.document.close();
    };

    // ==================== COMPONENTE REUTILIZÁVEL: ASSINAR DOCUMENTO ====================
    window.solicitarAssinaturaDigital = function(opcoes = {}) {
        return new Promise(async (resolve) => {
            if (!window.currentUser) {
                notificar('Sessão de usuário não identificada.', 'error');
                resolve(null);
                return;
            }

            const moduloId = String(opcoes.moduloId || window.__paginaAtualSGC || '').trim();
            const documentoTipo = String(opcoes.documentoTipo || '').trim().toUpperCase();
            const documentoId = String(opcoes.documentoId || '').trim();
            const papelAssinante = String(opcoes.papelAssinante || 'RESPONSAVEL').trim().toUpperCase();
            const tituloDocumento = opcoes.tituloDocumento || `${documentoTipo} #${documentoId}`;
            const resumoDados = opcoes.resumoDados || {};
            const payloadOficial = opcoes.payloadOficial !== undefined ? opcoes.payloadOficial : { documentoTipo, documentoId, resumoDados };

            if (!moduloId || !documentoTipo || !documentoId) {
                notificar('Parâmetros obrigatórios do documento não informados para assinatura.', 'error');
                resolve(null);
                return;
            }

            if (documentoTipo !== 'TESTE_VALIDACAO') {
                if (['ORDEM_COMPRA', 'ADVERTENCIA'].includes(documentoTipo) && ['SOLICITANTE', 'SUPERVISOR', 'COORDENADOR', 'GERENTE'].includes(papelAssinante)) {
                    const niveisDoc = documentoTipo === 'ORDEM_COMPRA'
                        ? (typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : null)
                        : (typeof window.obterNiveisAdv === 'function' ? window.obterNiveisAdv() : null);
                    let permitidoPapel = true;
                    if (niveisDoc) {
                        if (papelAssinante === 'SOLICITANTE') permitidoPapel = niveisDoc.assinarSolicitante;
                        else if (papelAssinante === 'SUPERVISOR') permitidoPapel = niveisDoc.assinarSupervisor;
                        else if (papelAssinante === 'COORDENADOR') permitidoPapel = niveisDoc.assinarCoordenador;
                        else if (papelAssinante === 'GERENTE') permitidoPapel = niveisDoc.assinarGerente;
                    }
                    if (!permitidoPapel) {
                        notificar(`Seu cargo/perfil não possui permissão para assinar como ${papelAssinante} neste documento.`, 'error');
                        resolve(null);
                        return;
                    }
                    const isSuper = !!(window.currentUser && window.currentUser.role === 'SuperAdmin');
                    if (!isSuper && !window.currentUser.cadastro_validado) {
                        notificar('Seu cadastro precisa estar validado (vínculo com RH + CPF válido) antes de assinar documentos digitais.', 'error');
                        resolve(null);
                        return;
                    }
                } else if (typeof window.podeAssinarModulo === 'function') {
                    const check = window.podeAssinarModulo(moduloId);
                    if (!check.permitido) {
                        notificar(check.motivo, 'error');
                        resolve(null);
                        return;
                    }
                }
            }

            const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
            if (!status || !status.ok) {
                notificar('Erro ao consultar seu perfil de assinatura digital.', 'error');
                resolve(null);
                return;
            }

            if (!status.possui_pin) {
                notificar('Configure seu PIN de 6 dígitos em "Meu Perfil & Assinatura" antes de assinar.', 'warning');
                if (typeof window.abrirModalMinhaAssinatura === 'function') window.abrirModalMinhaAssinatura('assinatura');
                resolve(null);
                return;
            }

            const hashSha256 = await window.gerarHashDocumentoSHA256(payloadOficial);

            const existente = document.getElementById('sgcModalAssinarDocumento');
            if (existente) existente.remove();

            const overlay = document.createElement('div');
            overlay.id = 'sgcModalAssinarDocumento';
            overlay.className = 'sgc-sign-overlay';
            overlay.style.zIndex = '10080';

            const resumoLinhas = Object.entries(resumoDados).map(([k, v]) => `
                <div class="sgc-cert-field">
                    <span>${esc(k)}</span>
                    <strong>${esc(v)}</strong>
                </div>
            `).join('');

            overlay.innerHTML = `
                <div class="sgc-sign-modal compact">
                    <div class="sgc-sign-header">
                        <h3><i class="fas fa-file-signature" style="color:#c084fc;"></i> Assinar Digitalmente</h3>
                        <button type="button" class="sgc-sign-close" id="btnFecharModalAssinar">&times;</button>
                    </div>

                    <div class="sgc-sign-body">
                        <div class="sgc-sign-section">
                            <h4><span><i class="fas fa-file-alt" style="color:#38bdf8; margin-right:6px;"></i>${esc(tituloDocumento)}</span></h4>
                            ${resumoLinhas ? `<div class="sgc-cert-grid">${resumoLinhas}</div>` : ''}
                            <div>
                                <span style="font-size:0.68rem; color:#94a3b8; text-transform:uppercase; font-weight:600; display:block; margin-bottom:3px;">Hash de Integridade (SHA-256)</span>
                                <div class="sgc-hash-mono">${esc(hashSha256)}</div>
                            </div>
                        </div>

                        <div class="sgc-sign-section">
                            <h4><span><i class="fas fa-user-check" style="color:#34d399; margin-right:6px;"></i>Assinante</span></h4>
                            <div class="sgc-cert-grid">
                                <div class="sgc-cert-field"><span>Nome</span><strong>${esc(status.nome_completo || status.username)}</strong></div>
                                <div class="sgc-cert-field"><span>CPF</span><strong>${esc(status.cpf_mascarado || 'Não informado')}</strong></div>
                                <div class="sgc-cert-field"><span>Cargo / Papel</span><strong>${esc(status.cargo_nome)} (${esc(papelAssinante)})</strong></div>
                            </div>
                            ${status.assinatura_url ? `
                                <div class="sgc-rubrica-preview-box" style="min-height:60px;">
                                    <img src="${esc(status.assinatura_url)}" alt="Sua rubrica" style="max-height:52px;">
                                </div>
                            ` : ''}
                        </div>

                        <div>
                            <label style="font-size:0.8rem; color:#e2e8f0; font-weight:700; display:block; margin-bottom:6px; text-align:center;">
                                Digite seu PIN pessoal de 6 dígitos para confirmar
                            </label>
                            <input type="password" inputmode="numeric" maxlength="6" id="sgcInputPinAssinar" class="sgc-pin-input" placeholder="••••••" autocomplete="off">
                            <div id="sgcErroPinAssinar" style="color:#f87171; font-size:0.78rem; margin-top:6px; text-align:center; min-height:18px;"></div>
                        </div>
                    </div>

                    <div class="sgc-sign-footer">
                        <button type="button" class="btn-secondary-dark" id="btnCancelarAssinar" style="padding:8px 16px;">Cancelar</button>
                        <button type="button" class="btn-primary-green" id="btnConfirmarAssinar" style="padding:8px 20px; font-weight:700; background:#7c3aed; border-color:#8b5cf6;">
                            <i class="fas fa-signature"></i> Confirmar Assinatura
                        </button>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);

            const inpPin = document.getElementById('sgcInputPinAssinar');
            const elErro = document.getElementById('sgcErroPinAssinar');
            const btnConf = document.getElementById('btnConfirmarAssinar');

            setTimeout(() => inpPin && inpPin.focus(), 60);

            inpPin?.addEventListener('input', () => {
                inpPin.value = inpPin.value.replace(/\D/g, '').slice(0, 6);
                if (elErro) elErro.textContent = '';
            });

            const fecharCancelar = () => {
                overlay.remove();
                resolve(null);
            };

            document.getElementById('btnFecharModalAssinar')?.addEventListener('click', fecharCancelar);
            document.getElementById('btnCancelarAssinar')?.addEventListener('click', fecharCancelar);

            const executarAssinatura = async () => {
                const pin = inpPin ? inpPin.value.trim() : '';
                if (!/^\d{6}$/.test(pin)) {
                    if (elErro) elErro.textContent = 'Digite os 6 números do seu PIN.';
                    inpPin?.focus();
                    return;
                }

                const prev = btnConf.innerHTML;
                btnConf.disabled = true;
                btnConf.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Validando PIN...';

                try {
                    const ip = await window.obterIpClienteAssinatura();
                    const { data, error } = await window.supabaseClient.rpc('sgc_assinar_documento_digital', {
                        p_usuario_id: Number(window.currentUser.id),
                        p_pin: pin,
                        p_modulo_id: moduloId,
                        p_documento_tipo: documentoTipo,
                        p_documento_id: documentoId,
                        p_hash_documento_sha256: hashSha256,
                        p_papel_assinante: papelAssinante,
                        p_payload_resumo: resumoDados,
                        p_ip_origem: ip,
                        p_user_agent: navigator.userAgent || ''
                    });

                    if (error) throw error;
                    if (!data || !data.ok) {
                        if (elErro) elErro.textContent = (data && data.erro) || 'Falha ao validar assinatura.';
                        btnConf.disabled = false;
                        btnConf.innerHTML = prev;
                        if (inpPin) { inpPin.value = ''; inpPin.focus(); }
                        return;
                    }

                    overlay.remove();
                    await window.atualizarIndicadorAssinaturaHeader();
                    const assinaturaEmitida = data.assinatura;
                    if (typeof opcoes.onAssinado === 'function') {
                        try { await opcoes.onAssinado(assinaturaEmitida); } catch (e) { console.error(e); }
                    }
                    resolve(assinaturaEmitida);
                } catch (e) {
                    console.error('[ASSINATURA] Erro RPC assinar:', e);
                    if (elErro) elErro.textContent = e.message || 'Erro de comunicação com o servidor.';
                    btnConf.disabled = false;
                    btnConf.innerHTML = prev;
                }
            };

            btnConf?.addEventListener('click', executarAssinatura);
            inpPin?.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    executarAssinatura();
                }
            });
        });
    };

    // ==================== MENU SUSPENSO DA CONTA NO CABEÇALHO ====================
    window.fecharUserAccountMenu = function() {
        const menu = document.getElementById('sgcUserMenuDropdown');
        const box = document.getElementById('sgcUserMenuContainer');
        const btnAv = document.getElementById('btnMinhaAssinaturaHeader');
        if (menu) menu.classList.remove('show');
        if (box) box.classList.remove('menu-open');
        if (btnAv) btnAv.setAttribute('aria-expanded', 'false');
    };

    window.toggleUserAccountMenu = function(event) {
        if (event) event.stopPropagation();
        const menu = document.getElementById('sgcUserMenuDropdown');
        const box = document.getElementById('sgcUserMenuContainer');
        const btnAv = document.getElementById('btnMinhaAssinaturaHeader');
        if (!menu) {
            if (typeof window.abrirModalMinhaAssinatura === 'function') window.abrirModalMinhaAssinatura('perfil');
            return;
        }

        const vaiAbrir = !menu.classList.contains('show');
        if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
        if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();
        if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();

        menu.classList.toggle('show', vaiAbrir);
        if (box) box.classList.toggle('menu-open', vaiAbrir);
        if (btnAv) btnAv.setAttribute('aria-expanded', vaiAbrir ? 'true' : 'false');

        if (vaiAbrir && window.currentUser) {
            const elMenuNome = document.getElementById('sgcMenuUserNome');
            if (elMenuNome && (!elMenuNome.textContent || elMenuNome.textContent === 'Usuário')) {
                elMenuNome.textContent = window.currentUser.nome_completo || window.currentUser.username || 'Usuário';
            }
        }
    };

    document.addEventListener('click', function(e) {
        if (!e.target.closest('#sgcUserMenuContainer')) {
            window.fecharUserAccountMenu();
        }
    });

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            window.fecharUserAccountMenu();
        }
    });
})();
