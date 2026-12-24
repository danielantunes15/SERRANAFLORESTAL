// ==================== core/js/meu_perfil_modal.js ====================
// Hub do Usuário: Pendentes de Assinatura, Rubrica (Desenho/Carimbo/Upload/Celular QR),
// PIN + Termo de Ciência, Histórico com Certificado/Impressão, Validador e Troca de Senha.

(function() {
    const SENHAS_COMUNS = new Set([
        '12345', '123456', '12345678', '123456789', '1234567890',
        'senha123', 'mudar123', 'serrana123', 'serranalog', 'admin123', 'qwerty123'
    ]);

    function esc(str) {
        return typeof window.sgcEscHtmlAssinatura === 'function'
            ? window.sgcEscHtmlAssinatura(str)
            : String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function fmtDataHora(iso) {
        return typeof window.sgcFormatarDataHoraBR === 'function'
            ? window.sgcFormatarDataHoraBR(iso)
            : (iso ? new Date(iso).toLocaleString('pt-BR') : '-');
    }

    function notificar(msg, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else alert(msg);
    }

    async function sha256Texto(txt) {
        const buf = new TextEncoder().encode(String(txt || ''));
        const hash = await crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    function validarNovaSenhaForte(senha, username) {
        const p = String(senha || '');
        if (p.length < 8) return { ok: false, motivo: 'A nova senha deve ter no mínimo 8 caracteres.' };
        if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return { ok: false, motivo: 'A nova senha deve conter pelo menos 1 letra e 1 número.' };
        const low = p.toLowerCase();
        if (SENHAS_COMUNS.has(low)) return { ok: false, motivo: 'Escolha uma senha mais segura. Esta senha é muito comum.' };
        if (username && low === String(username).trim().toLowerCase()) return { ok: false, motivo: 'A senha não pode ser igual ao seu login.' };
        return { ok: true, motivo: '' };
    }

    function montarBaseUrlSistema() {
        const loc = window.location;
        const dir = loc.pathname.endsWith('/')
            ? loc.pathname
            : loc.pathname.substring(0, loc.pathname.lastIndexOf('/') + 1);
        return `${loc.origin}${dir}`;
    }

    function renderizarCertificadoHTML(a, idBtnImprimir = null) {
        const dtFmt = fmtDataHora(a.assinado_em);
        const cpfMasc = a.cpf_mascarado || (a.cpf_assinante && a.cpf_assinante.length === 11
            ? `***.${a.cpf_assinante.slice(3, 6)}.${a.cpf_assinante.slice(6, 9)}-**`
            : '-');

        return `
            <div class="sgc-cert-card ${a.revogada ? 'revogada' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <i class="fas ${a.revogada ? 'fa-ban' : 'fa-check-circle'}" style="font-size:1.3rem; color:${a.revogada ? '#f87171' : '#34d399'};"></i>
                        <div>
                            <strong style="color:${a.revogada ? '#f87171' : '#34d399'}; font-size:0.93rem;">
                                ${a.revogada ? 'ASSINATURA REVOGADA' : 'ASSINATURA DIGITAL AUTÊNTICA'}
                            </strong>
                            <div style="font-size:0.75rem; color:#38bdf8; font-family:monospace; font-weight:700;">${esc(a.codigo_verificacao)}</div>
                        </div>
                    </div>
                    ${idBtnImprimir ? `
                        <button type="button" class="btn-secondary-dark" id="${idBtnImprimir}" style="padding:5px 11px; font-size:0.76rem;">
                            <i class="fas fa-print"></i> Imprimir Comprovante
                        </button>
                    ` : ''}
                </div>

                <div class="sgc-cert-grid">
                    <div class="sgc-cert-field"><span>Assinante</span><strong>${esc(a.nome_assinante)}</strong></div>
                    <div class="sgc-cert-field"><span>CPF</span><strong>${esc(cpfMasc)}</strong></div>
                    <div class="sgc-cert-field"><span>Cargo / Papel</span><strong>${esc(a.cargo_na_data || '-')} (${esc(a.papel_assinante || '-')})</strong></div>
                    <div class="sgc-cert-field"><span>Filial</span><strong>${esc(a.filial_nome || 'Corporativo')}</strong></div>
                    <div class="sgc-cert-field"><span>Documento</span><strong>${esc(a.documento_tipo)} #${esc(a.documento_id)}</strong></div>
                    <div class="sgc-cert-field"><span>Data / Hora (Servidor)</span><strong>${esc(dtFmt)}</strong></div>
                </div>

                ${a.rubrica_url ? `
                    <div>
                        <span style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; font-weight:600; display:block; margin-bottom:4px;">Rubrica Registrada</span>
                        <div class="sgc-rubrica-preview-box" style="max-width:280px; min-height:56px;">
                            <img src="${esc(a.rubrica_url)}" alt="Rubrica" style="max-height:50px;">
                        </div>
                    </div>
                ` : ''}

                <div>
                    <span style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; font-weight:600; display:block; margin-bottom:3px;">Hash de Integridade do Documento (SHA-256)</span>
                    <div class="sgc-hash-mono">${esc(a.hash_documento_sha256 || '')}</div>
                </div>

                ${a.revogada ? `
                    <div style="background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.35); border-radius:8px; padding:8px 12px; font-size:0.78rem; color:#fca5a5;">
                        <strong>Revogada por ${esc(a.revogada_por || '-')}</strong> em ${esc(fmtDataHora(a.revogada_em))} — Motivo: ${esc(a.motivo_revogacao || '-')}
                    </div>
                ` : ''}
            </div>`;
    }

    // ==================== MODAL PRINCIPAL DO USUÁRIO ====================
    window.abrirModalMinhaAssinatura = async function(abaInicial = null) {
        if (!window.currentUser) {
            notificar('Faça login para acessar seu perfil e assinatura digital.', 'warning');
            return;
        }

        const existente = document.getElementById('sgcModalMinhaAssinatura');
        if (existente) existente.remove();

        const status = await window.obterStatusAssinaturaUsuario(window.currentUser.id);
        if (!status || !status.ok) {
            notificar('Não foi possível carregar seu perfil. Verifique se o SQL da Fase 3.5 foi executado no Supabase.', 'error');
            return;
        }

        const pendentesCount = Number(status.pendentes_assinatura || 0);
        const abaAtivaInicial = abaInicial || (pendentesCount > 0 ? 'pendentes' : 'perfil');

        const podeAssinarStatus = status.cadastro_validado || (status.is_superadmin && status.cpf_valido);
        const corIdentidade = podeAssinarStatus ? '#34d399' : '#fbbf24';
        const txtIdentidade = podeAssinarStatus
            ? `Validada (${status.cpf_mascarado})`
            : (!status.cpf_valido ? 'CPF pendente no RH' : 'Vínculo RH pendente');

        const nomeExibicao = status.nome_completo || status.username;

        const overlay = document.createElement('div');
        overlay.id = 'sgcModalMinhaAssinatura';
        overlay.className = 'sgc-sign-overlay';

        overlay.innerHTML = `
            <div class="sgc-sign-modal">
                <div class="sgc-sign-header">
                    <h3><i class="fas fa-user-shield" style="color:#c084fc;"></i> Meu Perfil, Segurança &amp; Assinatura</h3>
                    <button type="button" class="sgc-sign-close" id="btnFecharMinhaAssinatura">&times;</button>
                </div>

                <div class="sgc-sign-body">
                    <div class="sgc-sign-status-grid">
                        <button type="button" class="sgc-sign-status-card" data-jump-tab="perfil" title="Ver dados cadastrais e identidade">
                            <span>Identidade</span>
                            <strong style="color:${corIdentidade};">${esc(txtIdentidade)}</strong>
                        </button>
                        <button type="button" class="sgc-sign-status-card" data-jump-tab="assinatura" title="Clique para criar ou alterar seu PIN">
                            <span>PIN de 6 Dígitos</span>
                            <strong style="color:${status.possui_pin ? '#34d399' : '#f87171'};">
                                ${status.possui_pin ? 'Configurado' : 'Pendente — configurar'}
                            </strong>
                        </button>
                        <button type="button" class="sgc-sign-status-card" data-jump-tab="assinatura" title="Clique para cadastrar ou trocar sua rubrica">
                            <span>Rubrica</span>
                            <strong style="color:${status.possui_rubrica ? '#34d399' : '#fbbf24'};">
                                ${status.possui_rubrica ? 'Salva' : 'Não cadastrada'}
                            </strong>
                        </button>
                        <button type="button" class="sgc-sign-status-card" data-jump-tab="pendentes" title="Ver documentos aguardando sua aprovação ou assinatura">
                            <span>Pendentes</span>
                            <strong id="sgcCardCountPend" style="color:${pendentesCount > 0 ? '#fbbf24' : '#38bdf8'};">${pendentesCount} doc(s)</strong>
                        </button>
                    </div>

                    <div class="sgc-sign-tabs">
                        <button type="button" class="sgc-sign-tab" data-signtab="perfil">
                            <i class="fas fa-id-card"></i> Meu Perfil &amp; Senha
                        </button>
                        <button type="button" class="sgc-sign-tab" data-signtab="pendentes">
                            <i class="fas fa-inbox"></i> Pendentes
                            <span class="sgc-sign-tab-pill ${pendentesCount > 0 ? 'alert' : ''}" id="sgcTabCountPend">${pendentesCount}</span>
                        </button>
                        <button type="button" class="sgc-sign-tab" data-signtab="assinatura">
                            <i class="fas fa-signature"></i> Rubrica &amp; PIN
                        </button>
                        <button type="button" class="sgc-sign-tab" data-signtab="historico">
                            <i class="fas fa-history"></i> Minhas Assinaturas
                            <span class="sgc-sign-tab-pill">${Number(status.total_assinaturas || 0)}</span>
                        </button>
                        <button type="button" class="sgc-sign-tab" data-signtab="validar">
                            <i class="fas fa-qrcode"></i> Validar Documento
                        </button>
                    </div>

                    <!-- ==================== ABA 1: PENDENTES DE ASSINATURA ==================== -->
                    <div id="sgcPane-pendentes" class="sgc-sign-pane" style="display:none; flex-direction:column; gap:10px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-size:0.8rem; color:#94a3b8;">Documentos encaminhados para sua assinatura digital no SGC.</span>
                            <button type="button" class="btn-secondary-dark" id="btnRecarregarPendentes" style="padding:5px 10px; font-size:0.75rem;">
                                <i class="fas fa-sync-alt"></i> Atualizar
                            </button>
                        </div>
                        <div id="sgcListaPendentes" style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
                            <div style="color:#94a3b8; font-size:0.82rem; padding:14px; text-align:center;">Carregando pendências...</div>
                        </div>
                    </div>

                    <!-- ==================== ABA 2: RUBRICA & PIN ==================== -->
                    <div id="sgcPane-assinatura" class="sgc-sign-pane" style="display:none; flex-direction:column; gap:14px;">
                        ${!podeAssinarStatus ? `
                            <div style="background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.35); color: #fcd34d; padding: 10px 12px; border-radius: 8px; font-size: 0.79rem;">
                                <i class="fas fa-exclamation-triangle"></i> Você já pode cadastrar sua rubrica e criar seu PIN, mas para assinar documentos oficiais peça ao administrador para completar seu <strong>vínculo com o RH e CPF</strong> em Usuários &amp; Acessos.
                            </div>
                        ` : ''}

                        <div class="sgc-sign-section">
                            <h4>
                                <span><i class="fas fa-pen-fancy" style="color:#38bdf8; margin-right:6px;"></i>1. Minha Rubrica / Assinatura</span>
                                <div class="sgc-rubrica-modes">
                                    <button type="button" class="sgc-mode-btn active" data-rmode="desenhar"><i class="fas fa-pen"></i> Desenhar</button>
                                    <button type="button" class="sgc-mode-btn" data-rmode="carimbo"><i class="fas fa-font"></i> Carimbo</button>
                                    <button type="button" class="sgc-mode-btn" data-rmode="upload"><i class="fas fa-upload"></i> Enviar Foto</button>
                                    <button type="button" class="sgc-mode-btn" data-rmode="celular"><i class="fas fa-mobile-alt"></i> Celular (QR)</button>
                                </div>
                            </h4>

                            ${status.assinatura_url ? `
                                <div>
                                    <span style="font-size:0.71rem; color:#94a3b8; display:block; margin-bottom:4px;">Rubrica atual salva no perfil:</span>
                                    <div class="sgc-rubrica-preview-box" id="sgcPreviewRubricaSalva"><img src="${esc(status.assinatura_url)}" alt="Rubrica atual"></div>
                                </div>
                            ` : ''}

                            <!-- Modo: Desenhar -->
                            <div id="sgcRMode-desenhar" style="display:flex; flex-direction:column; gap:8px;">
                                <div style="display:flex; justify-content:flex-end; gap:6px;">
                                    <button type="button" class="btn-secondary-dark" id="btnDesfazerPad" style="padding:4px 10px; font-size:0.73rem;"><i class="fas fa-undo"></i> Desfazer</button>
                                    <button type="button" class="btn-secondary-dark" id="btnLimparPad" style="padding:4px 10px; font-size:0.73rem;"><i class="fas fa-eraser"></i> Limpar</button>
                                </div>
                                <div class="sgc-canvas-box">
                                    <canvas id="sgcCanvasRubrica"></canvas>
                                    <span class="sgc-canvas-hint">Assine com o mouse ou dedo</span>
                                </div>
                            </div>

                            <!-- Modo: Carimbo Automático -->
                            <div id="sgcRMode-carimbo" style="display:none; flex-direction:column; gap:10px;">
                                <div>
                                    <label style="font-size:0.74rem; color:#94a3b8; display:block; margin-bottom:4px;">Texto da assinatura estilizada</label>
                                    <input type="text" id="sgcCarimboTexto" class="sgc-text-input" value="${esc(nomeExibicao)}">
                                </div>
                                <div class="sgc-carimbo-styles" id="sgcCarimboOpcoes"></div>
                                <div>
                                    <span style="font-size:0.71rem; color:#94a3b8; display:block; margin-bottom:4px;">Pré-visualização em PNG transparente:</span>
                                    <div class="sgc-rubrica-preview-box"><img id="sgcCarimboPreviewImg" alt="Prévia carimbo"></div>
                                </div>
                            </div>

                            <!-- Modo: Upload de Imagem -->
                            <div id="sgcRMode-upload" style="display:none; flex-direction:column; gap:10px;">
                                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                                    <input type="file" id="sgcUploadRubricaFile" accept="image/png,image/jpeg,image/webp" style="font-size:0.8rem; color:#cbd5e1; flex:1;">
                                    <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.76rem; color:#cbd5e1; cursor:pointer;">
                                        <input type="checkbox" id="sgcUploadLimparFundo" checked style="accent-color:#38bdf8;"> Remover fundo branco
                                    </label>
                                </div>
                                <div class="sgc-rubrica-preview-box" id="sgcUploadPreviewBox">
                                    <span style="color:#64748b; font-size:0.78rem;">Selecione uma foto ou PNG da sua assinatura em papel branco</span>
                                </div>
                            </div>

                            <!-- Modo: Celular via QR Code -->
                            <div id="sgcRMode-celular" style="display:none; flex-direction:column; gap:10px;">
                                <div class="sgc-qr-panel">
                                    <div class="sgc-qr-box" id="sgcQrCodeBox">
                                        <span style="color:#475569; font-size:0.75rem; text-align:center;">Clique em Gerar QR Code</span>
                                    </div>
                                    <div style="flex:1; min-width:220px; display:flex; flex-direction:column; gap:8px;">
                                        <strong style="font-size:0.86rem; color:#f8fafc;"><i class="fas fa-mobile-alt" style="color:#38bdf8;"></i> Assine com o dedo na tela do celular</strong>
                                        <p style="margin:0; font-size:0.76rem; color:#94a3b8; line-height:1.45;">
                                            Escaneie o QR Code com a câmera do celular (ou envie o link abaixo). Assim que você salvar no celular, a rubrica aparece aqui automaticamente. Link válido por 10 minutos.
                                        </p>
                                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                            <button type="button" class="btn-primary-blue" id="btnGerarQrMobile" style="padding:6px 12px; font-size:0.78rem;">
                                                <i class="fas fa-qrcode"></i> Gerar Novo QR Code
                                            </button>
                                            <button type="button" class="btn-secondary-dark" id="btnCopiarLinkMobile" style="padding:6px 12px; font-size:0.78rem; display:none;">
                                                <i class="fas fa-copy"></i> Copiar Link
                                            </button>
                                        </div>
                                        <div id="sgcStatusQrMobile" style="font-size:0.75rem; color:#fbbf24;"></div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="sgc-sign-section">
                            <h4>
                                <span><i class="fas fa-lock" style="color:#c084fc; margin-right:6px;"></i>2. ${status.possui_pin ? 'Alterar PIN de Assinatura (Opcional)' : 'Criar PIN de Assinatura (6 dígitos)'}</span>
                            </h4>
                            <p style="margin:0; font-size:0.75rem; color:#94a3b8;">
                                PIN pessoal e intransferível solicitado sempre que você assinar um documento oficial no SGC.
                            </p>
                            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">
                                ${status.possui_pin ? `
                                    <div>
                                        <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">PIN Atual</label>
                                        <input type="password" inputmode="numeric" maxlength="6" id="sgcPinAtual" class="sgc-pin-input" placeholder="••••••" autocomplete="off">
                                    </div>
                                ` : ''}
                                <div>
                                    <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">${status.possui_pin ? 'Novo PIN (6 dígitos)' : 'PIN (6 dígitos)'}</label>
                                    <input type="password" inputmode="numeric" maxlength="6" id="sgcPinNovo" class="sgc-pin-input" placeholder="••••••" autocomplete="new-password">
                                </div>
                                <div>
                                    <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">Confirmar PIN</label>
                                    <input type="password" inputmode="numeric" maxlength="6" id="sgcPinConfirmar" class="sgc-pin-input" placeholder="••••••" autocomplete="new-password">
                                </div>
                            </div>

                            ${!status.termo_aceito ? `
                                <label class="sgc-termo-box">
                                    <input type="checkbox" id="sgcChkTermoCiencia">
                                    <span>
                                        <strong>Termo de Ciência e Responsabilidade (Lei nº 14.063/2020):</strong> Declaro que meu PIN de assinatura de 6 dígitos é pessoal, secreto e intransferível, assumindo integral responsabilidade jurídica pelos documentos assinados eletronicamente com minhas credenciais no SGC.
                                    </span>
                                </label>
                            ` : `
                                <div style="font-size:0.74rem; color:#34d399; display:flex; align-items:center; gap:6px;">
                                    <i class="fas fa-file-contract"></i> Termo de Ciência (${esc(status.termo_versao || 'v1.0')}) aceito em ${esc(fmtDataHora(status.termo_aceito_em))}.
                                </div>
                            `}
                        </div>
                    </div>

                    <!-- ==================== ABA 3: MINHAS ASSINATURAS (HISTÓRICO + CERTIFICADO) ==================== -->
                    <div id="sgcPane-historico" class="sgc-sign-pane" style="display:none; flex-direction:column; gap:10px;">
                        <div id="sgcDetalheCertHistorico" style="display:none;"></div>
                        <div id="sgcMinhasAssinaturasLista" style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:8px;">
                            <div style="color:#94a3b8; font-size:0.82rem; padding:14px; text-align:center;">Carregando histórico...</div>
                        </div>
                    </div>

                    <!-- ==================== ABA 4: VALIDAR DOCUMENTO (ABERTO A TODOS OS USUÁRIOS) ==================== -->
                    <div id="sgcPane-validar" class="sgc-sign-pane" style="display:none; flex-direction:column; gap:12px;">
                        <div class="sgc-sign-section">
                            <h4><span><i class="fas fa-qrcode" style="color:#38bdf8; margin-right:6px;"></i>Conferir Autenticidade de Documento Assinado</span></h4>
                            <p style="margin:0; font-size:0.76rem; color:#94a3b8;">
                                Digite o código impresso no rodapé do documento (ex: <strong>SGC-2026-A1B2C3D4</strong>) para verificar quem assinou, data/hora oficial e hash de integridade SHA-256.
                            </p>
                            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                <input type="text" id="sgcInputValidarUser" class="sgc-text-input" style="flex:1; min-width:220px; font-family:monospace; text-transform:uppercase;" placeholder="SGC-2026-XXXXXXXX">
                                <button type="button" class="btn-primary-blue" id="btnValidarDocUser" style="padding:8px 16px; font-size:0.82rem; font-weight:700;">
                                    <i class="fas fa-check-circle"></i> Validar
                                </button>
                            </div>
                        </div>
                        <div id="sgcResultadoValidarUser" style="display:none;"></div>
                    </div>

                    <!-- ==================== ABA 5: MEU PERFIL & TROCA DE SENHA ==================== -->
                    <div id="sgcPane-perfil" class="sgc-sign-pane" style="display:none; flex-direction:column; gap:14px;">
                        <div class="sgc-sign-section">
                            <h4><span><i class="fas fa-id-card" style="color:#38bdf8; margin-right:6px;"></i>Dados Cadastrais &amp; Prontidão</span></h4>
                            <div class="sgc-cert-grid">
                                <div class="sgc-cert-field"><span>Nome Completo</span><strong>${esc(status.nome_completo || '-')}</strong></div>
                                <div class="sgc-cert-field"><span>Login (Username)</span><strong>${esc(status.username)}</strong></div>
                                <div class="sgc-cert-field"><span>Cargo / Função</span><strong>${esc(status.cargo_nome || '-')}</strong></div>
                                <div class="sgc-cert-field"><span>Filial Base</span><strong>${esc(status.filial_nome || '-')}</strong></div>
                                <div class="sgc-cert-field"><span>CPF</span><strong>${esc(status.cpf_mascarado || 'Não cadastrado')}</strong></div>
                                <div class="sgc-cert-field"><span>E-mail Corporativo</span><strong>${esc(status.email_corporativo || 'Não cadastrado')}</strong></div>
                                <div class="sgc-cert-field"><span>Vínculo RH</span><strong style="color:${status.colaborador_id ? '#34d399' : '#fbbf24'};">${status.colaborador_id ? 'Vinculado' : 'Pendente'}</strong></div>
                                <div class="sgc-cert-field"><span>Última troca de senha</span><strong>${esc(status.senha_alterada_em ? fmtDataHora(status.senha_alterada_em) : 'Sem registro')}</strong></div>
                            </div>
                        </div>

                        <div class="sgc-sign-section">
                            <h4><span><i class="fas fa-key" style="color:#fbbf24; margin-right:6px;"></i>Alterar Minha Senha de Login</span></h4>
                            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
                                <div>
                                    <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">Senha Atual</label>
                                    <input type="password" id="sgcSenhaAtual" class="sgc-text-input" placeholder="Digite sua senha atual" autocomplete="current-password">
                                </div>
                                <div>
                                    <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">Nova Senha</label>
                                    <input type="password" id="sgcSenhaNova1" class="sgc-text-input" placeholder="Mínimo 8 caracteres" autocomplete="new-password">
                                </div>
                                <div>
                                    <label style="font-size:0.73rem; color:#94a3b8; display:block; margin-bottom:4px;">Confirmar Nova Senha</label>
                                    <input type="password" id="sgcSenhaNova2" class="sgc-text-input" placeholder="Repita a nova senha" autocomplete="new-password">
                                </div>
                            </div>
                            <div style="display:flex; gap:14px; flex-wrap:wrap; font-size:0.74rem; color:#94a3b8;">
                                <span id="sgcReqSenha8"><i class="fas fa-circle" style="font-size:0.45rem; margin-right:5px;"></i>Mín. 8 caracteres</span>
                                <span id="sgcReqSenhaLN"><i class="fas fa-circle" style="font-size:0.45rem; margin-right:5px;"></i>Letras e números</span>
                                <span id="sgcReqSenhaEq"><i class="fas fa-circle" style="font-size:0.45rem; margin-right:5px;"></i>Confirmação igual</span>
                            </div>
                            <div style="display:flex; justify-content:flex-end;">
                                <button type="button" class="btn-primary-blue" id="btnSalvarNovaSenhaPerfil" style="padding:8px 16px; font-size:0.82rem; font-weight:700;">
                                    <i class="fas fa-lock"></i> Atualizar Senha de Login
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="sgc-sign-footer" id="sgcFooterModalPerfil">
                    ${status.possui_pin && podeAssinarStatus ? `
                        <button type="button" class="btn-secondary-dark" id="btnTestarAssinatura" style="margin-right:auto; padding:8px 14px; font-size:0.8rem; border-color: rgba(168,85,247,0.45); color:#d8b4fe;">
                            <i class="fas fa-vial"></i> Testar Assinatura
                        </button>
                    ` : (!status.possui_pin ? `
                        <button type="button" class="btn-secondary-dark" id="btnAtalhoConfigPin" style="margin-right:auto; padding:8px 14px; font-size:0.8rem; border-color: rgba(168,85,247,0.45); color:#d8b4fe;">
                            <i class="fas fa-signature"></i> Configurar Rubrica &amp; PIN
                        </button>
                    ` : '')}
                    <button type="button" class="btn-secondary-dark" id="btnCancelarMinhaAssinatura" style="padding:8px 16px;">Fechar</button>
                    <button type="button" class="btn-primary-green" id="btnSalvarMinhaAssinatura" style="padding:8px 18px; font-weight:700;">
                        <i class="fas fa-save"></i> Salvar Rubrica / PIN
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // ---- Estado interno do modal ----
        let pad = null;
        let modoRubricaAtivo = 'desenhar';
        let estiloCarimboAtivo = 'elegante';
        let uploadDataUrlPronto = null;
        let qrPollTimer = null;
        let qrLinkAtual = '';

        const pararPollingQr = () => {
            if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null; }
        };

        const fechar = () => {
            pararPollingQr();
            if (pad) pad.destruir();
            overlay.remove();
        };

        document.getElementById('btnFecharMinhaAssinatura')?.addEventListener('click', fechar);
        document.getElementById('btnCancelarMinhaAssinatura')?.addEventListener('click', fechar);

        // Só aceita números nos inputs de PIN
        overlay.querySelectorAll('.sgc-pin-input').forEach(inp => {
            inp.addEventListener('input', () => {
                inp.value = inp.value.replace(/\D/g, '').slice(0, 6);
            });
        });

        // ---- Alternância de Abas ----
        const ativarAba = async (nomeAba) => {
            overlay.querySelectorAll('.sgc-sign-tab').forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-signtab') === nomeAba);
            });
            overlay.querySelectorAll('.sgc-sign-pane').forEach(p => {
                p.style.display = p.id === `sgcPane-${nomeAba}` ? 'flex' : 'none';
            });

            const btnSalvar = document.getElementById('btnSalvarMinhaAssinatura');
            if (btnSalvar) btnSalvar.style.display = nomeAba === 'assinatura' ? 'inline-flex' : 'none';
            const btnAtalhoPin = document.getElementById('btnAtalhoConfigPin');
            if (btnAtalhoPin) btnAtalhoPin.style.display = nomeAba === 'assinatura' ? 'none' : 'inline-flex';
            const btnTestar = document.getElementById('btnTestarAssinatura');
            if (btnTestar) btnTestar.style.display = (nomeAba === 'assinatura' || nomeAba === 'historico') ? 'inline-flex' : 'none';

            if (nomeAba === 'assinatura') {
                if (!pad) {
                    const canvas = document.getElementById('sgcCanvasRubrica');
                    if (canvas && typeof window.criarPadAssinaturaCanvas === 'function') {
                        setTimeout(() => { if (!pad) pad = window.criarPadAssinaturaCanvas(canvas); }, 30);
                    }
                }
            } else {
                pararPollingQr();
            }

            if (nomeAba === 'pendentes') await carregarAbaPendentes();
            if (nomeAba === 'historico') await carregarAbaHistorico();
        };

        overlay.querySelectorAll('.sgc-sign-tab').forEach(btn => {
            btn.addEventListener('click', () => ativarAba(btn.getAttribute('data-signtab')));
        });
        overlay.querySelectorAll('[data-jump-tab]').forEach(card => {
            card.addEventListener('click', () => ativarAba(card.getAttribute('data-jump-tab')));
        });
        document.getElementById('btnAtalhoConfigPin')?.addEventListener('click', () => ativarAba('assinatura'));

        // ---- Modos de Rubrica (Desenhar / Carimbo / Upload / Celular QR) ----
        const atualizarCarimboUI = () => {
            const txt = document.getElementById('sgcCarimboTexto')?.value || nomeExibicao;
            const estilos = window.ESTILOS_CARIMBO_ASSINATURA || [];
            const boxOpcoes = document.getElementById('sgcCarimboOpcoes');
            if (boxOpcoes) {
                boxOpcoes.innerHTML = estilos.map(est => `
                    <button type="button" class="sgc-carimbo-option ${estiloCarimboAtivo === est.id ? 'selected' : ''}" data-cestilo="${est.id}">
                        <div style="font:${est.font.replace(/\d+px/, '26px')}; line-height:1.25;">${esc(txt)}</div>
                        <div style="font-size:0.65rem; color:#475569; margin-top:2px; font-family:Inter,sans-serif;">${esc(est.label)}</div>
                    </button>
                `).join('');
                boxOpcoes.querySelectorAll('[data-cestilo]').forEach(el => {
                    el.addEventListener('click', () => {
                        estiloCarimboAtivo = el.getAttribute('data-cestilo');
                        atualizarCarimboUI();
                    });
                });
            }
            const imgPrev = document.getElementById('sgcCarimboPreviewImg');
            if (imgPrev && typeof window.gerarRubricaCarimboPNG === 'function') {
                imgPrev.src = window.gerarRubricaCarimboPNG(txt, estiloCarimboAtivo);
            }
        };

        document.getElementById('sgcCarimboTexto')?.addEventListener('input', atualizarCarimboUI);
        document.getElementById('btnLimparPad')?.addEventListener('click', () => pad && pad.limpar());
        document.getElementById('btnDesfazerPad')?.addEventListener('click', () => pad && pad.desfazer());

        const ativarModoRubrica = (modo) => {
            modoRubricaAtivo = modo;
            overlay.querySelectorAll('.sgc-mode-btn').forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-rmode') === modo);
            });
            ['desenhar', 'carimbo', 'upload', 'celular'].forEach(m => {
                const el = document.getElementById(`sgcRMode-${m}`);
                if (el) el.style.display = m === modo ? 'flex' : 'none';
            });
            if (modo !== 'celular') pararPollingQr();
            if (modo === 'carimbo') atualizarCarimboUI();
            if (modo === 'celular' && !qrLinkAtual) gerarSessaoQrMobile();
        };

        overlay.querySelectorAll('.sgc-mode-btn').forEach(b => {
            b.addEventListener('click', () => ativarModoRubrica(b.getAttribute('data-rmode')));
        });

        // Upload de imagem da assinatura
        const processarArquivoUpload = async () => {
            const inp = document.getElementById('sgcUploadRubricaFile');
            const chkLimpar = document.getElementById('sgcUploadLimparFundo');
            const box = document.getElementById('sgcUploadPreviewBox');
            if (!inp || !inp.files || !inp.files[0] || !box) return;
            try {
                uploadDataUrlPronto = await window.processarUploadRubricaParaPNG(inp.files[0], !!(chkLimpar && chkLimpar.checked));
                box.innerHTML = `<img src="${uploadDataUrlPronto}" alt="Prévia upload">`;
            } catch (err) {
                uploadDataUrlPronto = null;
                notificar(err.message || 'Erro ao processar imagem.', 'error');
            }
        };
        document.getElementById('sgcUploadRubricaFile')?.addEventListener('change', processarArquivoUpload);
        document.getElementById('sgcUploadLimparFundo')?.addEventListener('change', processarArquivoUpload);

        // QR Code Mobile
        const gerarSessaoQrMobile = async () => {
            pararPollingQr();
            const qrBox = document.getElementById('sgcQrCodeBox');
            const elStatus = document.getElementById('sgcStatusQrMobile');
            const btnCopiar = document.getElementById('btnCopiarLinkMobile');
            if (!qrBox || !window.supabaseClient) return;

            qrBox.innerHTML = '<span style="color:#475569; font-size:0.75rem;"><i class="fas fa-spinner fa-spin"></i> Gerando...</span>';
            if (elStatus) elStatus.textContent = '';

            try {
                const { data, error } = await window.supabaseClient.rpc('sgc_criar_sessao_rubrica_mobile', {
                    p_usuario_id: Number(status.usuario_id)
                });
                if (error) throw error;
                if (!data || !data.ok) throw new Error((data && data.erro) || 'Falha ao iniciar sessão mobile.');

                const token = data.token;
                qrLinkAtual = `${montarBaseUrlSistema()}assinar_celular.html?token=${encodeURIComponent(token)}`;
                qrBox.innerHTML = '';

                if (typeof window.QRCode === 'function') {
                    new window.QRCode(qrBox, {
                        text: qrLinkAtual,
                        width: 150,
                        height: 150,
                        colorDark: '#0f172a',
                        colorLight: '#ffffff'
                    });
                } else {
                    const img = document.createElement('img');
                    img.alt = 'QR Code';
                    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrLinkAtual)}`;
                    qrBox.appendChild(img);
                }

                if (btnCopiar) btnCopiar.style.display = 'inline-flex';
                if (elStatus) {
                    elStatus.style.color = '#fbbf24';
                    elStatus.innerHTML = '<i class="fas fa-clock"></i> Aguardando você assinar no celular...';
                }

                qrPollTimer = setInterval(async () => {
                    try {
                        const { data: st } = await window.supabaseClient.rpc('sgc_status_sessao_rubrica_mobile', { p_token: token });
                        if (!st || !st.ok) return;
                        if (st.status === 'CONCLUIDO' && st.assinatura_url) {
                            pararPollingQr();
                            if (elStatus) {
                                elStatus.style.color = '#34d399';
                                elStatus.innerHTML = '<i class="fas fa-check-circle"></i> Rubrica recebida do celular e salva no seu perfil!';
                            }
                            notificar('Rubrica recebida do celular com sucesso!', 'success');
                            await window.atualizarIndicadorAssinaturaHeader();
                            setTimeout(() => { fechar(); window.abrirModalMinhaAssinatura('assinatura'); }, 900);
                        } else if (st.status === 'EXPIRADO') {
                            pararPollingQr();
                            if (elStatus) {
                                elStatus.style.color = '#f87171';
                                elStatus.innerHTML = '<i class="fas fa-exclamation-circle"></i> QR Code expirado. Clique em "Gerar Novo QR Code".';
                            }
                        }
                    } catch (e) {}
                }, 2500);
            } catch (e) {
                qrBox.innerHTML = '<span style="color:#ef4444; font-size:0.72rem; text-align:center;">Erro ao gerar QR</span>';
                if (elStatus) elStatus.textContent = e.message || 'Verifique se o SQL da Fase 3.5 foi executado.';
            }
        };

        document.getElementById('btnGerarQrMobile')?.addEventListener('click', gerarSessaoQrMobile);
        document.getElementById('btnCopiarLinkMobile')?.addEventListener('click', async () => {
            if (!qrLinkAtual) return;
            try {
                await navigator.clipboard.writeText(qrLinkAtual);
                notificar('Link copiado! Abra no celular para desenhar sua rubrica.', 'success');
            } catch (e) {
                prompt('Copie o link abaixo e abra no celular:', qrLinkAtual);
            }
        });

        // ---- Aba Pendentes (Tempo Real: Ordens de Compra + demais módulos) ----
        const formatarMoedaPerfil = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

        const obterEstiloEtapaPend = (p) => {
            const acao = String(p.acao_tipo || 'ASSINAR').toUpperCase();
            const papel = String(p.papel_assinante || '').toUpperCase();
            if (acao === 'APROVAR') {
                return { cls: 'stage-aprovar', icon: 'fa-check-double', btnLabel: 'Aprovar Ordem', btnStyle: 'background:#0f766e; border-color:#14b8a6;' };
            }
            if (papel === 'SUPERVISOR') {
                return { cls: 'stage-sup', icon: 'fa-signature', btnLabel: 'Assinar (Supervisor)', btnStyle: 'background:#0284c7; border-color:#38bdf8;' };
            }
            if (papel === 'COORDENADOR') {
                return { cls: 'stage-coord', icon: 'fa-signature', btnLabel: 'Assinar (Coordenador)', btnStyle: 'background:#4f46e5; border-color:#818cf8;' };
            }
            if (papel === 'GERENTE') {
                return { cls: 'stage-gerente', icon: 'fa-file-signature', btnLabel: 'Confirmar Assinatura', btnStyle: 'background:#7c3aed; border-color:#a855f7;' };
            }
            return { cls: 'stage-solic', icon: 'fa-signature', btnLabel: 'Assinar Agora', btnStyle: 'background:#7c3aed; border-color:#8b5cf6;' };
        };

        const carregarAbaPendentes = async () => {
            const listaEl = document.getElementById('sgcListaPendentes');
            if (!listaEl) return;
            listaEl.innerHTML = '<div style="color:#94a3b8; font-size:0.82rem; padding:14px; text-align:center;"><i class="fas fa-spinner fa-spin"></i> Buscando pendências em tempo real...</div>';

            const pends = await window.obterPendenciasAssinaturaUsuario(status.usuario_id);
            const pill = document.getElementById('sgcTabCountPend');
            if (pill) {
                pill.textContent = String(pends.length);
                pill.classList.toggle('alert', pends.length > 0);
            }
            const cardPend = document.getElementById('sgcCardCountPend');
            if (cardPend) {
                cardPend.textContent = `${pends.length} doc(s)`;
                cardPend.style.color = pends.length > 0 ? '#fbbf24' : '#38bdf8';
            }

            if (pends.length === 0) {
                listaEl.innerHTML = `
                    <div style="text-align:center; padding:26px 14px; color:#94a3b8; background:rgba(15,23,42,0.5); border-radius:10px; border:1px dashed rgba(148,163,184,0.2);">
                        <i class="fas fa-check-circle" style="font-size:1.6rem; color:#34d399; margin-bottom:8px; display:block;"></i>
                        <strong style="color:#e2e8f0; display:block; font-size:0.88rem;">Tudo em dia!</strong>
                        <span style="font-size:0.78rem;">Você não possui documentos aguardando aprovação ou assinatura digital no momento.</span>
                    </div>`;
                return;
            }

            listaEl.innerHTML = pends.map((p, idx) => {
                const st = obterEstiloEtapaPend(p);
                const etapaTxt = p.etapa_label || `Assinar (${p.papel_assinante || 'Responsável'})`;
                const valorHtml = (p.valor_total !== null && p.valor_total !== undefined)
                    ? ` • <strong style="color:#38bdf8;">${formatarMoedaPerfil(p.valor_total)}</strong>`
                    : '';
                const urgHtml = p.prioridade === 'Urgente'
                    ? ` <span class="sgc-pend-urgente">Urgente</span>`
                    : '';
                const dirHtml = p.direcionado_para
                    ? `<div style="font-size:0.7rem; color:#fcd34d; margin-top:3px;"><i class="fas fa-user-tag"></i> Direcionado a: <strong>${esc(p.direcionado_para)}</strong></div>`
                    : '';

                return `
                <div class="sgc-item-row pendente">
                    <div style="flex:1; min-width:240px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                            <span class="sgc-pend-stage-pill ${st.cls}">
                                <i class="fas ${st.icon}"></i> ${esc(etapaTxt)}
                            </span>
                            ${urgHtml}
                        </div>
                        <div style="font-size:0.85rem; font-weight:700; color:#f8fafc;">${esc(p.titulo_documento)}</div>
                        <div style="font-size:0.73rem; color:#94a3b8; margin-top:2px;">
                            Solicitante: <strong style="color:#cbd5e1;">${esc(p.solicitante_nome || '—')}</strong>${valorHtml}
                            ${p.filial_nome ? ` • ${esc(p.filial_nome)}` : ''} • ${esc(fmtDataHora(p.criado_em))}
                        </div>
                        ${dirHtml}
                    </div>
                    <div class="sgc-pend-actions">
                        ${['ORDEM_COMPRA', 'ADVERTENCIA'].includes(String(p.documento_tipo || '').toUpperCase()) ? `
                            <button type="button" class="btn-secondary-dark" data-abrir-pend="${idx}" style="padding:6px 10px; font-size:0.76rem;" title="Abrir ficha completa do documento">
                                <i class="fas fa-eye"></i> Ver Ficha
                            </button>
                        ` : ''}
                        <button type="button" class="btn-primary-green" data-assinar-pend="${idx}" style="padding:6px 13px; font-size:0.77rem; font-weight:700; ${st.btnStyle}">
                            <i class="fas ${st.icon}"></i> ${esc(st.btnLabel)}
                        </button>
                    </div>
                </div>`;
            }).join('');

            listaEl.querySelectorAll('[data-abrir-pend]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const p = pends[Number(btn.getAttribute('data-abrir-pend'))];
                    if (p && typeof window.abrirDocumentoPendenteNoModulo === 'function') {
                        await window.abrirDocumentoPendenteNoModulo(p);
                    }
                });
            });

            listaEl.querySelectorAll('[data-assinar-pend]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const p = pends[Number(btn.getAttribute('data-assinar-pend'))];
                    if (!p) return;

                    const docTipo = String(p.documento_tipo || '').toUpperCase();
                    const acaoTipo = String(p.acao_tipo || 'ASSINAR').toUpperCase();
                    const papel = String(p.papel_assinante || '').toUpperCase();

                    if (docTipo === 'ORDEM_COMPRA') {
                        const ocId = Number(p.documento_id);
                        if (acaoTipo === 'APROVAR' && typeof window.aprovarOcGerente === 'function') {
                            await window.aprovarOcGerente(ocId);
                        } else if (papel === 'SOLICITANTE' && typeof window.assinarOcComoSolicitante === 'function') {
                            await window.assinarOcComoSolicitante(ocId);
                        } else if (papel === 'SUPERVISOR' && typeof window.assinarOcComoSupervisor === 'function') {
                            await window.assinarOcComoSupervisor(ocId);
                        } else if (papel === 'COORDENADOR' && typeof window.assinarOcComoCoordenador === 'function') {
                            await window.assinarOcComoCoordenador(ocId);
                        } else if (papel === 'GERENTE' && typeof window.assinarOcComoGerente === 'function') {
                            await window.assinarOcComoGerente(ocId);
                        } else {
                            notificar('Módulo de Ordens de Compra não carregado. Clique em "Ver Ficha".', 'warning');
                            return;
                        }
                        await window.atualizarIndicadorAssinaturaHeader();
                        await carregarAbaPendentes();
                        return;
                    }

                    if (docTipo === 'ADVERTENCIA') {
                        const advId = Number(p.documento_id);
                        if (acaoTipo === 'APROVAR' && typeof window.aprovarAdvGerente === 'function') {
                            await window.aprovarAdvGerente(advId);
                        } else if (papel === 'SOLICITANTE' && typeof window.assinarAdvComoSolicitante === 'function') {
                            await window.assinarAdvComoSolicitante(advId);
                        } else if (papel === 'SUPERVISOR' && typeof window.assinarAdvComoSupervisor === 'function') {
                            await window.assinarAdvComoSupervisor(advId);
                        } else if (papel === 'COORDENADOR' && typeof window.assinarAdvComoCoordenador === 'function') {
                            await window.assinarAdvComoCoordenador(advId);
                        } else if (papel === 'GERENTE' && typeof window.assinarAdvComoGerente === 'function') {
                            await window.assinarAdvComoGerente(advId);
                        } else {
                            notificar('Módulo de Advertências não carregado. Clique em "Ver Ficha".', 'warning');
                            return;
                        }
                        await window.atualizarIndicadorAssinaturaHeader();
                        await carregarAbaPendentes();
                        return;
                    }

                    const res = await window.solicitarAssinaturaDigital({
                        moduloId: p.modulo_id,
                        documentoTipo: p.documento_tipo,
                        documentoId: p.documento_id,
                        papelAssinante: p.papel_assinante,
                        tituloDocumento: p.titulo_documento,
                        resumoDados: p.resumo_dados || {},
                        payloadOficial: p.payload_oficial || p.resumo_dados || {}
                    });
                    if (res && res.codigo_verificacao) {
                        notificar(`Documento assinado! Código: ${res.codigo_verificacao}`, 'success');
                        await window.atualizarIndicadorAssinaturaHeader();
                        await carregarAbaPendentes();
                    }
                });
            });
        };
        document.getElementById('btnRecarregarPendentes')?.addEventListener('click', carregarAbaPendentes);

        // ---- Aba Histórico (com Ver Certificado & Imprimir Comprovante Monocromático) ----
        const carregarAbaHistorico = async () => {
            const cont = document.getElementById('sgcMinhasAssinaturasLista');
            const boxDetalhe = document.getElementById('sgcDetalheCertHistorico');
            if (!cont || !window.supabaseClient) return;

            try {
                const { data, error } = await window.supabaseClient
                    .from('assinaturas_digitais')
                    .select('*')
                    .eq('usuario_id', Number(status.usuario_id))
                    .order('assinado_em', { ascending: false })
                    .limit(50);

                if (error) throw error;
                if (!data || data.length === 0) {
                    cont.innerHTML = '<div style="color:#64748b; font-size:0.82rem; padding:18px; text-align:center;">Você ainda não emitiu nenhuma assinatura digital.</div>';
                    return;
                }

                cont.innerHTML = data.map((a, idx) => `
                    <div class="sgc-item-row ${a.revogada ? 'revogada' : ''}">
                        <div>
                            <div style="font-size:0.82rem; font-weight:700; color:#f8fafc;">
                                ${esc(a.documento_tipo)} #${esc(a.documento_id)}
                                <span style="font-size:0.67rem; margin-left:6px; padding:1px 6px; border-radius:4px; background:${a.revogada ? 'rgba(239,68,68,0.18); color:#f87171;' : 'rgba(16,185,129,0.15); color:#34d399;'}">
                                    ${a.revogada ? 'Revogada' : 'Válida'}
                                </span>
                            </div>
                            <div style="font-size:0.72rem; color:#94a3b8; margin-top:2px;">
                                Cód: <strong style="color:#38bdf8; font-family:monospace;">${esc(a.codigo_verificacao)}</strong> • ${esc(fmtDataHora(a.assinado_em))}
                            </div>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" class="btn-secondary-dark" data-cert-ver="${idx}" style="padding:4px 9px; font-size:0.72rem;">
                                <i class="fas fa-certificate"></i> Certificado
                            </button>
                            <button type="button" class="btn-secondary-dark" data-cert-print="${idx}" style="padding:4px 9px; font-size:0.72rem;" title="Imprimir comprovante">
                                <i class="fas fa-print"></i>
                            </button>
                            <button type="button" class="btn-secondary-dark" data-cert-copy="${idx}" style="padding:4px 9px; font-size:0.72rem;" title="Copiar código">
                                <i class="fas fa-copy"></i>
                            </button>
                        </div>
                    </div>
                `).join('');

                cont.querySelectorAll('[data-cert-ver]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const a = data[Number(btn.getAttribute('data-cert-ver'))];
                        if (!a || !boxDetalhe) return;
                        boxDetalhe.style.display = 'block';
                        boxDetalhe.innerHTML = renderizarCertificadoHTML(a, 'btnImprimirCertHistAtual');
                        document.getElementById('btnImprimirCertHistAtual')?.addEventListener('click', () => {
                            window.imprimirComprovanteAssinaturaDigital(a);
                        });
                    });
                });

                cont.querySelectorAll('[data-cert-print]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const a = data[Number(btn.getAttribute('data-cert-print'))];
                        if (a) window.imprimirComprovanteAssinaturaDigital(a);
                    });
                });

                cont.querySelectorAll('[data-cert-copy]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const a = data[Number(btn.getAttribute('data-cert-copy'))];
                        if (a) {
                            navigator.clipboard?.writeText(a.codigo_verificacao);
                            notificar('Código copiado!', 'info');
                        }
                    });
                });
            } catch (e) {
                cont.innerHTML = `<div style="color:#f87171; font-size:0.8rem; padding:12px;">Erro ao carregar histórico: ${esc(e.message || e)}</div>`;
            }
        };

        // ---- Aba Validar Documento ----
        const executarValidacaoUser = async () => {
            const inp = document.getElementById('sgcInputValidarUser');
            const box = document.getElementById('sgcResultadoValidarUser');
            if (!inp || !box) return;
            const cod = inp.value.trim().toUpperCase();
            if (!cod) { notificar('Digite o código de verificação.', 'warning'); return; }

            box.style.display = 'block';
            box.innerHTML = '<div class="sgc-cert-card" style="text-align:center; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Consultando autenticidade...</div>';

            const res = await window.verificarCodigoAssinatura(cod);
            if (!res || !res.ok || !res.encontrada) {
                box.innerHTML = `
                    <div class="sgc-cert-card revogada">
                        <strong style="color:#f87171;"><i class="fas fa-times-circle"></i> Código não encontrado: ${esc(cod)}</strong>
                        <span style="font-size:0.79rem; color:#cbd5e1;">${esc((res && res.erro) || 'Verifique se o código foi digitado corretamente.')}</span>
                    </div>`;
                return;
            }

            const a = res.assinatura;
            box.innerHTML = renderizarCertificadoHTML(a, 'btnImprimirCertValidUser');
            document.getElementById('btnImprimirCertValidUser')?.addEventListener('click', () => {
                window.imprimirComprovanteAssinaturaDigital(a);
            });
        };
        document.getElementById('btnValidarDocUser')?.addEventListener('click', executarValidacaoUser);
        document.getElementById('sgcInputValidarUser')?.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); executarValidacaoUser(); }
        });

        // ---- Aba Meu Perfil & Trocar Senha ----
        const atualizarReqSenhaPerfil = () => {
            const p1 = document.getElementById('sgcSenhaNova1')?.value || '';
            const p2 = document.getElementById('sgcSenhaNova2')?.value || '';
            const set = (id, ok) => {
                const el = document.getElementById(id);
                if (!el) return;
                el.style.color = ok ? '#34d399' : '#94a3b8';
                const ic = el.querySelector('i');
                if (ic) { ic.className = ok ? 'fas fa-check-circle' : 'fas fa-circle'; ic.style.fontSize = ok ? '0.72rem' : '0.45rem'; }
            };
            set('sgcReqSenha8', p1.length >= 8);
            set('sgcReqSenhaLN', /[A-Za-z]/.test(p1) && /[0-9]/.test(p1));
            set('sgcReqSenhaEq', p1.length > 0 && p1 === p2);
        };
        document.getElementById('sgcSenhaNova1')?.addEventListener('input', atualizarReqSenhaPerfil);
        document.getElementById('sgcSenhaNova2')?.addEventListener('input', atualizarReqSenhaPerfil);

        document.getElementById('btnSalvarNovaSenhaPerfil')?.addEventListener('click', async () => {
            const atual = document.getElementById('sgcSenhaAtual')?.value || '';
            const n1 = document.getElementById('sgcSenhaNova1')?.value || '';
            const n2 = document.getElementById('sgcSenhaNova2')?.value || '';

            if (!atual) { notificar('Informe sua senha atual.', 'warning'); return; }
            const val = validarNovaSenhaForte(n1, status.username);
            if (!val.ok) { notificar(val.motivo, 'warning'); return; }
            if (n1 !== n2) { notificar('A confirmação da nova senha não coincide.', 'warning'); return; }

            const btn = document.getElementById('btnSalvarNovaSenhaPerfil');
            const prev = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Atualizando...';

            try {
                const hashAtual = await sha256Texto(atual);
                const hashNova = await sha256Texto(n1);

                const { data, error } = await window.supabaseClient.rpc('sgc_trocar_minha_senha', {
                    p_usuario_id: Number(status.usuario_id),
                    p_senha_atual_hash: hashAtual,
                    p_senha_atual_raw: atual,
                    p_senha_nova_hash: hashNova
                });
                if (error) throw error;
                if (!data || !data.ok) {
                    notificar((data && data.erro) || 'Não foi possível alterar a senha.', 'error');
                    btn.disabled = false;
                    btn.innerHTML = prev;
                    return;
                }

                // Sincroniza também com o Supabase Auth se houver sessão Auth ativa
                try {
                    await window.supabaseClient.auth.updateUser({ password: n1 });
                } catch (eAuth) {
                    console.warn('[PERFIL] Aviso ao sincronizar senha com Supabase Auth:', eAuth);
                }

                ['sgcSenhaAtual', 'sgcSenhaNova1', 'sgcSenhaNova2'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.value = '';
                });
                atualizarReqSenhaPerfil();
                notificar('Senha de login atualizada com sucesso!', 'success');
            } catch (e) {
                console.error('[PERFIL] Erro ao trocar senha:', e);
                notificar(`Erro ao trocar senha: ${e.message || e}`, 'error');
            } finally {
                btn.disabled = false;
                btn.innerHTML = prev;
            }
        });

        // ---- Botão Testar Assinatura ----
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
                window.abrirModalMinhaAssinatura('historico');
            }
        });

        // ---- Salvar Rubrica + PIN + Termo de Ciência ----
        document.getElementById('btnSalvarMinhaAssinatura')?.addEventListener('click', async () => {
            const pinAtual = document.getElementById('sgcPinAtual')?.value.trim() || '';
            const pinNovo = document.getElementById('sgcPinNovo')?.value.trim() || '';
            const pinConf = document.getElementById('sgcPinConfirmar')?.value.trim() || '';
            const chkTermo = document.getElementById('sgcChkTermoCiencia');

            // Determina se há nova rubrica conforme modo selecionado
            let dataUrlRubrica = null;
            if (modoRubricaAtivo === 'desenhar' && pad && pad.temDesenho()) {
                dataUrlRubrica = pad.exportarPNG();
            } else if (modoRubricaAtivo === 'carimbo') {
                const txtCarimbo = (document.getElementById('sgcCarimboTexto')?.value || '').trim();
                if (txtCarimbo) dataUrlRubrica = window.gerarRubricaCarimboPNG(txtCarimbo, estiloCarimboAtivo);
            } else if (modoRubricaAtivo === 'upload' && uploadDataUrlPronto) {
                dataUrlRubrica = uploadDataUrlPronto;
            }

            if (!dataUrlRubrica && !pinNovo) {
                notificar('Desenhe/gere/envie sua rubrica ou preencha o PIN de 6 dígitos para salvar.', 'warning');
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
                if (!status.termo_aceito && (!chkTermo || !chkTermo.checked)) {
                    notificar('Marque o aceite do Termo de Ciência e Responsabilidade (Lei nº 14.063/2020) para criar seu PIN.', 'warning');
                    return;
                }
            }

            const btnSalvar = document.getElementById('btnSalvarMinhaAssinatura');
            const prevTxt = btnSalvar.innerHTML;
            btnSalvar.disabled = true;
            btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

            try {
                let rubricaUrl = null;
                if (dataUrlRubrica) {
                    rubricaUrl = await window.enviarRubricaParaStorage(status.usuario_id, dataUrlRubrica);
                }

                const ipTermo = (!status.termo_aceito && pinNovo) ? await window.obterIpClienteAssinatura() : null;

                const { data, error } = await window.supabaseClient.rpc('sgc_salvar_perfil_assinatura', {
                    p_usuario_id: Number(status.usuario_id),
                    p_pin_novo: pinNovo || null,
                    p_pin_atual: pinAtual || null,
                    p_assinatura_url: rubricaUrl,
                    p_aceitou_termo: !!(status.termo_aceito || (chkTermo && chkTermo.checked)),
                    p_termo_ip: ipTermo,
                    p_termo_versao: 'v1.0'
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
                window.abrirModalMinhaAssinatura('assinatura');
            } catch (e) {
                console.error('[PERFIL] Erro ao salvar rubrica/PIN:', e);
                notificar(`Erro ao salvar perfil: ${e.message || e}`, 'error');
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = prevTxt;
            }
        });

        // Ativa aba inicial
        await ativarAba(abaAtivaInicial);
    };

    window.abrirModalMeuPerfil = function(abaInicial = 'perfil') {
        return window.abrirModalMinhaAssinatura(abaInicial);
    };

    // ==================== LEMBRETE DISCRETO APENAS NA TELA INICIAL (SEM POP-UP) ====================
    window.atualizarLembreteAssinaturaHome = async function(statusPreCarregado = null) {
        const slot = document.getElementById('sgcHomeAssinaturaLembrete');
        if (!slot || !window.currentUser) return;

        const status = statusPreCarregado || await window.obterStatusAssinaturaUsuario(window.currentUser.id);
        if (!status || !status.ok) return;

        const pendentes = Number(status.pendentes_assinatura || 0);
        const podeAssinarAlgum = typeof window.usuarioPossuiPermissaoAssinarEmAlgumModulo === 'function'
            ? window.usuarioPossuiPermissaoAssinarEmAlgumModulo()
            : false;

        if (pendentes > 0) {
            slot.innerHTML = `
                <div class="sgc-home-assinatura-banner alerta-pend">
                    <div class="sgc-home-assinatura-banner-text">
                        <i class="fas fa-file-signature" style="font-size:1.25rem; color:#fbbf24;"></i>
                        <div>
                            <strong>Você tem ${pendentes} documento(s) aguardando aprovação ou assinatura</strong>
                            <span>Revise, aprove ou assine com seu PIN pessoal diretamente na caixa de pendentes.</span>
                        </div>
                    </div>
                    <button type="button" class="sgc-home-assinatura-btn" style="background:#d97706; border-color:#f59e0b;" onclick="window.abrirModalMinhaAssinatura('pendentes')">
                        <i class="fas fa-inbox"></i> Ver Pendentes (${pendentes})
                    </button>
                </div>`;
            return;
        }

        if (podeAssinarAlgum && !status.possui_pin) {
            slot.innerHTML = `
                <div class="sgc-home-assinatura-banner">
                    <div class="sgc-home-assinatura-banner-text">
                        <i class="fas fa-signature" style="font-size:1.25rem; color:#c084fc;"></i>
                        <div>
                            <strong>Configure sua Assinatura Digital</strong>
                            <span>Seu perfil tem permissão para assinar documentos. Cadastre sua rubrica e seu PIN de 6 dígitos quando puder.</span>
                        </div>
                    </div>
                    <button type="button" class="sgc-home-assinatura-btn" onclick="window.abrirModalMinhaAssinatura('assinatura')">
                        <i class="fas fa-pen-nib"></i> Configurar Agora
                    </button>
                </div>`;
            return;
        }

        slot.innerHTML = '';
    };
})();
