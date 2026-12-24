// ==================== core/js/assinatura_digital.js ====================
// Motor Global de Assinatura Digital Auditável (Fase 3)
// - Rubrica manuscrita (mouse + touch) com upload para Storage (bucket 'assinaturas')
// - PIN individual de 6 dígitos (bcrypt no PostgreSQL, nunca exposto no navegador)
// - Hash SHA-256 determinístico do documento + Código de Verificação único
// - Componente reutilizável: window.solicitarAssinaturaDigital(...)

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

    // Serialização JSON canônica (chaves ordenadas recursivamente) para SHA-256 determinístico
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

    async function obterIpClienteRapido() {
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
    }

    function dataUrlParaBlob(dataUrl) {
        const partes = dataUrl.split(',');
        const mime = partes[0].match(/:(.*?);/)[1];
        const bin = atob(partes[1]);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: mime });
    }

    async function enviarRubricaParaStorage(userId, dataUrlPng) {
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
    }

    // ==================== CONSULTAS DE STATUS E VERIFICAÇÃO ====================
    window.obterStatusAssinaturaUsuario = async function(userId = null) {
        const uid = userId || (window.currentUser ? window.currentUser.id : null);
        if (!uid || !window.supabaseClient) return null;
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_status_assinatura_usuario', {
                p_usuario_id: Number(uid)
            });
            if (error) throw error;
            return data || null;
        } catch (e) {
            console.warn('[ASSINATURA] Erro ao consultar status:', e.message || e);
            return null;
        }
    };

    window.atualizarIndicadorAssinaturaHeader = async function() {
        const dot = document.getElementById('sgcAssinaturaHeaderDot');
        const btn = document.getElementById('btnMinhaAssinaturaHeader');
        if (!dot || !btn || !window.currentUser) return;

        const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
        if (!status || !status.ok) return;

        const pronta = !!(status.possui_pin && (status.cadastro_validado || (status.is_superadmin && status.cpf_valido)));
        dot.classList.toggle('pronta', pronta);
        btn.title = pronta
            ? 'Minha Assinatura Digital (Configurada e pronta)'
            : 'Minha Assinatura Digital (Configure seu PIN e rubrica)';

        window.currentUser.possui_pin_assinatura = !!status.possui_pin;
        window.currentUser.assinatura_url = status.assinatura_url || null;
        window.currentUser.cadastro_validado = !!status.cadastro_validado;
        try { localStorage.setItem('ccol_user_session', JSON.stringify(window.currentUser)); } catch (e) {}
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

    // ==================== BLOCO CORPORATIVO MONOCROMÁTICO PARA IMPRESSÃO/PDF ====================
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
                    Autenticidade verificável no SGC (Configurações → Usuários &amp; Acessos → Assinaturas &amp; Validador) mediante código acima. Assinatura eletrônica avançada (Lei nº 14.063/2020).
                </div>
            </div>`;
    };

    // ==================== CONTROLE DO CANVAS DE RUBRICA (MOUSE + TOUCH) ====================
    function inicializarPadAssinatura(canvas) {
        const ctx = canvas.getContext('2d');
        const ratio = Math.max(window.devicePixelRatio || 1, 1);
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(rect.width || 560, 280);
        const h = Math.max(rect.height || 165, 140);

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
    }

    // ==================== MODAL: MINHA ASSINATURA DIGITAL (AUTOATENDIMENTO) ====================
    window.abrirModalMinhaAssinatura = async function() {
        if (!window.currentUser) {
            notificar('Faça login para configurar sua assinatura digital.', 'warning');
            return;
        }

        const existente = document.getElementById('sgcModalMinhaAssinatura');
        if (existente) existente.remove();

        const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
        if (!status || !status.ok) {
            notificar('Não foi possível carregar o perfil de assinatura. Verifique se o SQL da Fase 3 foi executado no Supabase.', 'error');
            return;
        }

        const overlay = document.createElement('div');
        overlay.id = 'sgcModalMinhaAssinatura';
        overlay.className = 'sgc-sign-overlay';

        const podeAssinarStatus = status.cadastro_validado || (status.is_superadmin && status.cpf_valido);
        const corIdentidade = podeAssinarStatus ? '#34d399' : '#fbbf24';
        const txtIdentidade = podeAssinarStatus
            ? `Validada (${status.cpf_mascarado})`
            : (!status.cpf_valido ? 'CPF pendente no cadastro' : 'Vínculo RH pendente');

        overlay.innerHTML = `
            <div class="sgc-sign-modal">
                <div class="sgc-sign-header">
                    <h3><i class="fas fa-signature" style="color:#c084fc;"></i> Minha Assinatura Digital</h3>
                    <button type="button" class="sgc-sign-close" id="btnFecharMinhaAssinatura">&times;</button>
                </div>

                <div class="sgc-sign-body">
                    <div class="sgc-sign-status-grid">
                        <div class="sgc-sign-status-card">
                            <span>Identidade Cadastral</span>
                            <strong style="color:${corIdentidade};">${esc(txtIdentidade)}</strong>
                        </div>
                        <div class="sgc-sign-status-card">
                            <span>PIN de 6 Dígitos</span>
                            <strong style="color:${status.possui_pin ? '#34d399' : '#f87171'};">
                                ${status.possui_pin ? 'Configurado' : 'Não configurado'}
                            </strong>
                        </div>
                        <div class="sgc-sign-status-card">
                            <span>Rubrica Manuscrita</span>
                            <strong style="color:${status.possui_rubrica ? '#34d399' : '#fbbf24'};">
                                ${status.possui_rubrica ? 'Salva' : 'Opcional / Pendente'}
                            </strong>
                        </div>
                        <div class="sgc-sign-status-card">
                            <span>Assinaturas Emitidas</span>
                            <strong style="color:#38bdf8;">${Number(status.total_assinaturas || 0)}</strong>
                        </div>
                    </div>

                    ${!podeAssinarStatus ? `
                        <div style="background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.35); color: #fcd34d; padding: 10px 12px; border-radius: 8px; font-size: 0.8rem;">
                            <i class="fas fa-exclamation-triangle"></i> Você já pode desenhar sua rubrica e criar seu PIN, mas para assinar documentos oficiais seu cadastro precisa ter <strong>CPF válido e vínculo com o RH</strong> (peça ao administrador em Usuários &amp; Acessos).
                        </div>
                    ` : ''}

                    <div class="sgc-sign-tabs">
                        <button type="button" class="sgc-sign-tab active" data-signtab="config">
                            <i class="fas fa-pen-nib"></i> Rubrica &amp; PIN
                        </button>
                        <button type="button" class="sgc-sign-tab" data-signtab="historico">
                            <i class="fas fa-history"></i> Minhas Assinaturas (${Number(status.total_assinaturas || 0)})
                        </button>
                    </div>

                    <div id="sgcSignPaneConfig" style="display:flex; flex-direction:column; gap:14px;">
                        <div class="sgc-sign-section">
                            <h4>
                                <span><i class="fas fa-pen-fancy" style="color:#38bdf8; margin-right:6px;"></i>1. Rubrica / Assinatura Manuscrita</span>
                                <div style="display:flex; gap:6px;">
                                    <button type="button" class="btn-secondary-dark" id="btnDesfazerPad" style="padding:4px 10px; font-size:0.74rem;"><i class="fas fa-undo"></i> Desfazer</button>
                                    <button type="button" class="btn-secondary-dark" id="btnLimparPad" style="padding:4px 10px; font-size:0.74rem;"><i class="fas fa-eraser"></i> Limpar</button>
                                </div>
                            </h4>
                            ${status.assinatura_url ? `
                                <div>
                                    <span style="font-size:0.72rem; color:#94a3b8; display:block; margin-bottom:4px;">Rubrica atual salva (desenhe abaixo apenas se desejar substituir):</span>
                                    <div class="sgc-rubrica-preview-box"><img src="${esc(status.assinatura_url)}" alt="Rubrica atual"></div>
                                </div>
                            ` : ''}
                            <div class="sgc-canvas-box">
                                <canvas id="sgcCanvasRubrica"></canvas>
                                <span class="sgc-canvas-hint">Assine com o mouse ou dedo</span>
                            </div>
                        </div>

                        <div class="sgc-sign-section">
                            <h4>
                                <span><i class="fas fa-lock" style="color:#c084fc; margin-right:6px;"></i>2. ${status.possui_pin ? 'Alterar PIN de Assinatura (Opcional)' : 'Criar PIN de Assinatura (6 dígitos)'}</span>
                            </h4>
                            <p style="margin:0; font-size:0.76rem; color:#94a3b8;">
                                Este PIN pessoal e intransferível será solicitado sempre que você assinar documentos no SGC. Evite sequências simples (ex: 123456).
                            </p>
                            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">
                                ${status.possui_pin ? `
                                    <div>
                                        <label style="font-size:0.74rem; color:#94a3b8; display:block; margin-bottom:4px;">PIN Atual</label>
                                        <input type="password" inputmode="numeric" maxlength="6" id="sgcPinAtual" class="sgc-pin-input" placeholder="••••••" autocomplete="off">
                                    </div>
                                ` : ''}
                                <div>
                                    <label style="font-size:0.74rem; color:#94a3b8; display:block; margin-bottom:4px;">${status.possui_pin ? 'Novo PIN (6 dígitos)' : 'PIN (6 dígitos)'}</label>
                                    <input type="password" inputmode="numeric" maxlength="6" id="sgcPinNovo" class="sgc-pin-input" placeholder="••••••" autocomplete="new-password">
                                </div>
                                <div>
                                    <label style="font-size:0.74rem; color:#94a3b8; display:block; margin-bottom:4px;">Confirmar PIN</label>
                                    <input type="password" inputmode="numeric" maxlength="6" id="sgcPinConfirmar" class="sgc-pin-input" placeholder="••••••" autocomplete="new-password">
                                </div>
                            </div>
                        </div>
                    </div>

                    <div id="sgcSignPaneHistorico" style="display:none; flex-direction:column; gap:10px;">
                        <div id="sgcMinhasAssinaturasLista" style="max-height:340px; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
                            <div style="color:#94a3b8; font-size:0.82rem; padding:12px; text-align:center;">Carregando histórico...</div>
                        </div>
                    </div>
                </div>

                <div class="sgc-sign-footer">
                    ${status.possui_pin && podeAssinarStatus ? `
                        <button type="button" class="btn-secondary-dark" id="btnTestarAssinatura" style="margin-right:auto; padding:8px 14px; font-size:0.82rem; border-color: rgba(168,85,247,0.45); color:#d8b4fe;">
                            <i class="fas fa-vial"></i> Testar Assinatura
                        </button>
                    ` : ''}
                    <button type="button" class="btn-secondary-dark" id="btnCancelarMinhaAssinatura" style="padding:8px 16px;">Fechar</button>
                    <button type="button" class="btn-primary-green" id="btnSalvarMinhaAssinatura" style="padding:8px 18px; font-weight:700;">
                        <i class="fas fa-save"></i> Salvar Perfil de Assinatura
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const canvas = document.getElementById('sgcCanvasRubrica');
        const pad = inicializarPadAssinatura(canvas);

        const fechar = () => {
            pad.destruir();
            overlay.remove();
        };

        document.getElementById('btnFecharMinhaAssinatura')?.addEventListener('click', fechar);
        document.getElementById('btnCancelarMinhaAssinatura')?.addEventListener('click', fechar);
        document.getElementById('btnLimparPad')?.addEventListener('click', () => pad.limpar());
        document.getElementById('btnDesfazerPad')?.addEventListener('click', () => pad.desfazer());

        // Só aceita dígitos nos inputs de PIN
        overlay.querySelectorAll('.sgc-pin-input').forEach(inp => {
            inp.addEventListener('input', () => {
                inp.value = inp.value.replace(/\D/g, '').slice(0, 6);
            });
        });

        // Alternância de abas internas
        overlay.querySelectorAll('.sgc-sign-tab').forEach(tabBtn => {
            tabBtn.addEventListener('click', async () => {
                const alvo = tabBtn.getAttribute('data-signtab');
                overlay.querySelectorAll('.sgc-sign-tab').forEach(b => b.classList.toggle('active', b === tabBtn));
                const pConf = document.getElementById('sgcSignPaneConfig');
                const pHist = document.getElementById('sgcSignPaneHistorico');
                if (pConf) pConf.style.display = alvo === 'config' ? 'flex' : 'none';
                if (pHist) pHist.style.display = alvo === 'historico' ? 'flex' : 'none';

                if (alvo === 'historico') {
                    await carregarMinhasAssinaturasNoModal(status.usuario_id);
                }
            });
        });

        // Botão de teste ponta a ponta
        document.getElementById('btnTestarAssinatura')?.addEventListener('click', async () => {
            const docIdTeste = `TESTE-${Date.now()}`;
            const res = await window.solicitarAssinaturaDigital({
                moduloId: 'gestao_usuarios',
                documentoTipo: 'TESTE_VALIDACAO',
                documentoId: docIdTeste,
                papelAssinante: 'TITULAR',
                tituloDocumento: 'Teste de Validação da Assinatura Digital',
                resumoDados: {
                    Finalidade: 'Verificação técnica de PIN, Rubrica e SHA-256',
                    Usuario: status.username,
                    Data: new Date().toLocaleDateString('pt-BR')
                },
                payloadOficial: { tipo: 'TESTE_VALIDACAO', id: docIdTeste, usuario_id: status.usuario_id, ts: new Date().toISOString() }
            });
            if (res && res.codigo_verificacao) {
                notificar(`Assinatura de teste emitida! Código: ${res.codigo_verificacao}`, 'success');
                fechar();
                window.abrirModalMinhaAssinatura();
            }
        });

        // Salvar Rubrica + PIN
        document.getElementById('btnSalvarMinhaAssinatura')?.addEventListener('click', async () => {
            const pinAtual = document.getElementById('sgcPinAtual')?.value.trim() || '';
            const pinNovo = document.getElementById('sgcPinNovo')?.value.trim() || '';
            const pinConf = document.getElementById('sgcPinConfirmar')?.value.trim() || '';
            const temDesenho = pad.temDesenho();

            if (!temDesenho && !pinNovo) {
                notificar('Desenhe sua rubrica ou preencha o PIN de 6 dígitos para salvar.', 'warning');
                return;
            }
            if (pinNovo) {
                if (!/^\d{6}$/.test(pinNovo)) {
                    notificar('O PIN deve conter exatamente 6 números.', 'warning');
                    return;
                }
                if (pinNovo !== pinConf) {
                    notificar('A confirmação do PIN não coincide.', 'warning');
                    return;
                }
                if (status.possui_pin && !/^\d{6}$/.test(pinAtual)) {
                    notificar('Informe seu PIN atual de 6 dígitos para alterá-lo.', 'warning');
                    return;
                }
            }

            const btnSalvar = document.getElementById('btnSalvarMinhaAssinatura');
            const prevTxt = btnSalvar.innerHTML;
            btnSalvar.disabled = true;
            btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

            try {
                let rubricaUrl = null;
                if (temDesenho) {
                    const dataUrl = pad.exportarPNG();
                    rubricaUrl = await enviarRubricaParaStorage(status.usuario_id, dataUrl);
                }

                const { data, error } = await window.supabaseClient.rpc('sgc_salvar_perfil_assinatura', {
                    p_usuario_id: Number(status.usuario_id),
                    p_pin_novo: pinNovo || null,
                    p_pin_atual: pinAtual || null,
                    p_assinatura_url: rubricaUrl
                });

                if (error) throw error;
                if (!data || !data.ok) {
                    notificar((data && data.erro) || 'Não foi possível salvar o perfil de assinatura.', 'error');
                    btnSalvar.disabled = false;
                    btnSalvar.innerHTML = prevTxt;
                    return;
                }

                await window.atualizarIndicadorAssinaturaHeader();
                notificar('Perfil de assinatura digital salvo com sucesso!', 'success');
                fechar();
                window.abrirModalMinhaAssinatura();
            } catch (e) {
                console.error('[ASSINATURA] Erro ao salvar perfil:', e);
                notificar(`Erro ao salvar perfil: ${e.message || e}`, 'error');
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = prevTxt;
            }
        });
    };

    async function carregarMinhasAssinaturasNoModal(userId) {
        const cont = document.getElementById('sgcMinhasAssinaturasLista');
        if (!cont || !window.supabaseClient) return;

        try {
            const { data, error } = await window.supabaseClient
                .from('assinaturas_digitais')
                .select('id, codigo_verificacao, documento_tipo, documento_id, papel_assinante, assinado_em, hash_documento_sha256, revogada')
                .eq('usuario_id', Number(userId))
                .order('assinado_em', { ascending: false })
                .limit(40);

            if (error) throw error;
            if (!data || data.length === 0) {
                cont.innerHTML = '<div style="color:#64748b; font-size:0.82rem; padding:16px; text-align:center;">Você ainda não emitiu nenhuma assinatura digital.</div>';
                return;
            }

            cont.innerHTML = data.map(a => `
                <div style="background: rgba(15,23,42,0.7); border:1px solid ${a.revogada ? 'rgba(239,68,68,0.35)' : 'rgba(148,163,184,0.14)'}; border-radius:8px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div>
                        <div style="font-size:0.82rem; font-weight:700; color:#f8fafc;">
                            ${esc(a.documento_tipo)} #${esc(a.documento_id)}
                            <span style="font-size:0.68rem; margin-left:6px; padding:1px 6px; border-radius:4px; background:${a.revogada ? 'rgba(239,68,68,0.18); color:#f87171;' : 'rgba(16,185,129,0.15); color:#34d399;'}">
                                ${a.revogada ? 'Revogada' : 'Válida'}
                            </span>
                        </div>
                        <div style="font-size:0.73rem; color:#94a3b8; margin-top:2px;">
                            Cód: <strong style="color:#38bdf8; font-family:monospace;">${esc(a.codigo_verificacao)}</strong> • ${esc(formatarDataHoraBR(a.assinado_em))}
                        </div>
                    </div>
                    <button type="button" class="btn-secondary-dark" style="padding:4px 9px; font-size:0.72rem;" onclick="navigator.clipboard?.writeText('${esc(a.codigo_verificacao)}'); window.mostrarToast?.('Código copiado!', 'info');">
                        <i class="fas fa-copy"></i> Copiar Cód.
                    </button>
                </div>
            `).join('');
        } catch (e) {
            cont.innerHTML = `<div style="color:#f87171; font-size:0.8rem; padding:12px;">Erro ao carregar histórico: ${esc(e.message || e)}</div>`;
        }
    }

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

            // Pré-checagem na matriz granular (exceto TESTE_VALIDACAO)
            if (documentoTipo !== 'TESTE_VALIDACAO' && typeof window.podeAssinarModulo === 'function') {
                const check = window.podeAssinarModulo(moduloId);
                if (!check.permitido) {
                    notificar(check.motivo, 'error');
                    resolve(null);
                    return;
                }
            }

            const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
            if (!status || !status.ok) {
                notificar('Erro ao consultar seu perfil de assinatura digital.', 'error');
                resolve(null);
                return;
            }

            if (!status.possui_pin) {
                notificar('Configure seu PIN de 6 dígitos em "Minha Assinatura" antes de assinar.', 'warning');
                window.abrirModalMinhaAssinatura();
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
                    const ip = await obterIpClienteRapido();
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
})();
