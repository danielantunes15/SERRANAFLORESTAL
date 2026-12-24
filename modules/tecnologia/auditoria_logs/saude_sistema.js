// ==================== modules/tecnologia/auditoria_logs/saude_sistema.js ====================
// Painel de Saúde do Sistema, Volumetria, Web vs App Android, Bloqueios e Retenção de Logs

(function() {
    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function notificar(msg, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else alert(msg);
    }

    async function buscarVersaoAtiva() {
        try {
            const resp = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
            if (resp.ok) {
                const j = await resp.json();
                return j.versao || j.version || 'N/D';
            }
        } catch (e) {}
        return 'N/D';
    }

    window.carregarBadgeSaudeSistema = async function() {
        if (!window.supabaseClient) return;
        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_saude_sistema');
            if (error || !data || !data.ok) return;
            const totalBloq = Array.isArray(data.bloqueados) ? data.bloqueados.length : 0;
            const badge = document.getElementById('badgeBloqueiosSaude');
            if (badge) {
                badge.textContent = String(totalBloq);
                badge.style.display = totalBloq > 0 ? 'inline-block' : 'none';
            }
        } catch (e) {}
    };

    window.renderizarPainelSaudeSistema = async function() {
        const container = document.getElementById('containerSaudeSistema');
        if (!container || !window.supabaseClient) return;

        container.innerHTML = '<div style="padding:30px; text-align:center; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Medindo latência e coletando métricas do sistema...</div>';

        const t0 = performance.now();
        try {
            const [versao, rpcRes] = await Promise.all([
                buscarVersaoAtiva(),
                window.supabaseClient.rpc('sgc_saude_sistema')
            ]);
            const latenciaMs = Math.round(performance.now() - t0);

            if (rpcRes.error || !rpcRes.data || !rpcRes.data.ok) {
                throw new Error((rpcRes.error && rpcRes.error.message) || 'Execute o script sql_fase7_tecnologia_melhorias.sql no Supabase.');
            }

            const d = rpcRes.data;
            const tab = d.tabelas || {};
            const ac = d.acessos_30d || {};
            const ret = d.retencao_logs || {};
            const at7 = d.atividade_7d || {};
            const bloqueados = Array.isArray(d.bloqueados) ? d.bloqueados : [];
            const isSuper = !!(window.currentUser && window.currentUser.role === 'SuperAdmin');

            const badge = document.getElementById('badgeBloqueiosSaude');
            if (badge) {
                badge.textContent = String(bloqueados.length);
                badge.style.display = bloqueados.length > 0 ? 'inline-block' : 'none';
            }

            const corLat = latenciaMs <= 350 ? '#34d399' : (latenciaMs <= 900 ? '#fbbf24' : '#f87171');
            const statusLat = latenciaMs <= 350 ? 'Excelente' : (latenciaMs <= 900 ? 'Moderada' : 'Alta');

            const totalAcessos = Number(ac.web || 0) + Number(ac.app || 0);
            const pctWeb = totalAcessos > 0 ? Math.round((Number(ac.web || 0) / totalAcessos) * 100) : 0;
            const pctApp = totalAcessos > 0 ? (100 - pctWeb) : 0;

            const cardsVolumes = [
                { nome: 'Logs de Auditoria', val: tab.logs_exclusao, ic: 'fa-stream', cor: '#a855f7' },
                { nome: 'Assinaturas Digitais', val: tab.assinaturas_digitais, ic: 'fa-signature', cor: '#34d399' },
                { nome: 'Ordens de Serviço', val: tab.ordens_servico, ic: 'fa-tools', cor: '#38bdf8' },
                { nome: 'Ordens de Compra', val: tab.suprimentos_ordens_compra, ic: 'fa-file-invoice-dollar', cor: '#60a5fa' },
                { nome: 'Advertências (RH)', val: tab.rh_advertencias, ic: 'fa-gavel', cor: '#fbbf24' },
                { nome: 'Frotas / Documentos', val: tab.frotas_documentos, ic: 'fa-truck', cor: '#22d3ee' },
                { nome: 'Usuários Ativos', val: tab.usuarios_ativos, ic: 'fa-users', cor: '#34d399' },
                { nome: 'Filiais Ativas', val: tab.filiais_ativas, ic: 'fa-building', cor: '#818cf8' }
            ];

            const bloqueadosHtml = bloqueados.length === 0
                ? `<div style="background:#0f172a; border:1px dashed #334155; border-radius:8px; padding:18px; text-align:center; color:#34d399; font-size:0.84rem;">
                       <i class="fas fa-check-circle" style="margin-right:6px;"></i> Nenhum usuário com PIN ou login bloqueado no momento.
                   </div>`
                : bloqueados.map(b => {
                    const atePin = b.pin_bloqueado_ate ? new Date(b.pin_bloqueado_ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
                    const ateLog = b.login_bloqueado_ate ? new Date(b.login_bloqueado_ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
                    return `
                        <div class="saude-lock-row">
                            <div>
                                <div style="font-weight:700; color:#f8fafc; font-size:0.85rem;">${esc(b.nome_completo)} <span style="color:#94a3b8; font-weight:500;">(@${esc(b.username)})</span></div>
                                <div style="font-size:0.74rem; color:#fca5a5; margin-top:2px;">
                                    ${esc(b.filial_nome)}
                                    ${b.pin_bloqueado ? ` • <strong>PIN bloqueado</strong> até ${esc(atePin)}` : ''}
                                    ${b.login_bloqueado ? ` • <strong>Login bloqueado</strong> até ${esc(ateLog)}` : ''}
                                </div>
                            </div>
                            ${(b.pin_bloqueado && isSuper) ? `
                                <button type="button" class="btn-purge" style="border-color:rgba(56,189,248,0.45); color:#7dd3fc; background:rgba(56,189,248,0.14);" onclick="window.desbloquearPinPelaSaude(${Number(b.id)}, '${esc(b.username)}')">
                                    <i class="fas fa-unlock"></i> Desbloquear PIN
                                </button>` : ''}
                        </div>`;
                }).join('');

            const ret90 = Number(ret.info_antigos_90d || 0);
            const ret180 = Number(ret.info_antigos_180d || 0);

            container.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                    <div style="font-size:0.84rem; color:#94a3b8;">
                        <i class="fas fa-server" style="color:#34d399; margin-right:6px;"></i>
                        Diagnóstico ao vivo do banco PostgreSQL (Supabase) • Hora do servidor: <strong style="color:#e2e8f0;">${esc(new Date(d.servidor_agora).toLocaleString('pt-BR'))}</strong>
                    </div>
                    <button type="button" class="btn-export btn-refresh" onclick="window.renderizarPainelSaudeSistema()">
                        <i class="fas fa-sync-alt"></i> Reavaliar Saúde
                    </button>
                </div>

                <div class="saude-grid-top">
                    <div class="saude-stat">
                        <span class="lbl"><i class="fas fa-code-branch" style="color:#38bdf8;"></i> Versão Ativa (version.json)</span>
                        <span class="val">v${esc(versao)}</span>
                        <span class="sub">Build web publicada em produção</span>
                    </div>
                    <div class="saude-stat">
                        <span class="lbl"><i class="fas fa-bolt" style="color:${corLat};"></i> Latência Supabase</span>
                        <span class="val" style="color:${corLat};">${latenciaMs} ms</span>
                        <span class="sub">Status da conexão: <strong>${statusLat}</strong></span>
                    </div>
                    <div class="saude-stat">
                        <span class="lbl"><i class="fas fa-wave-square" style="color:#a855f7;"></i> Eventos (Últimos 7 dias)</span>
                        <span class="val">${Number(at7.eventos_log || 0).toLocaleString('pt-BR')}</span>
                        <span class="sub">${Number(at7.assinaturas || 0)} assinatura(s) digital(is) na semana</span>
                    </div>
                    <div class="saude-stat">
                        <span class="lbl"><i class="fas fa-user-lock" style="color:${bloqueados.length > 0 ? '#f87171' : '#34d399'};"></i> Bloqueios Ativos Agora</span>
                        <span class="val" style="color:${bloqueados.length > 0 ? '#f87171' : '#34d399'};">${bloqueados.length}</span>
                        <span class="sub">${Number(tab.assinaturas_revogadas || 0)} assinatura(s) revogada(s) no histórico</span>
                    </div>
                </div>

                <div class="saude-panels">
                    <div class="saude-card">
                        <h4>
                            <span><i class="fas fa-database" style="color:#38bdf8; margin-right:6px;"></i> Volumetria das Tabelas Principais</span>
                            <small style="color:#64748b; font-weight:600;">Tempo real</small>
                        </h4>
                        <div class="saude-vol-grid">
                            ${cardsVolumes.map(c => `
                                <div class="saude-vol-item">
                                    <span><i class="fas ${c.ic}" style="color:${c.cor}; margin-right:5px;"></i>${esc(c.nome)}</span>
                                    <strong>${Number(c.val || 0).toLocaleString('pt-BR')}</strong>
                                </div>
                            `).join('')}
                        </div>

                        <div style="margin-top:6px; padding-top:12px; border-top:1px solid #334155;">
                            <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:6px;">
                                <span style="color:#cbd5e1; font-weight:700;"><i class="fas fa-mobile-alt" style="color:#22d3ee; margin-right:5px;"></i> Acessos Web vs. App Android (30 dias)</span>
                                <span style="color:#94a3b8;">${totalAcessos.toLocaleString('pt-BR')} eventos c/ agente</span>
                            </div>
                            <div class="saude-bar-split">
                                <div style="width:${pctWeb}%; background:#38bdf8;" title="Web / Navegador: ${pctWeb}%"></div>
                                <div style="width:${pctApp}%; background:#34d399;" title="App Android: ${pctApp}%"></div>
                            </div>
                            <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:#94a3b8; margin-top:6px;">
                                <span><i class="fas fa-desktop" style="color:#38bdf8;"></i> Web: <strong style="color:#f8fafc;">${Number(ac.web || 0).toLocaleString('pt-BR')}</strong> (${pctWeb}%)</span>
                                <span><i class="fab fa-android" style="color:#34d399;"></i> App Android: <strong style="color:#f8fafc;">${Number(ac.app || 0).toLocaleString('pt-BR')}</strong> (${pctApp}%)</span>
                            </div>
                        </div>
                    </div>

                    <div style="display:flex; flex-direction:column; gap:14px;">
                        <div class="saude-card">
                            <h4>
                                <span><i class="fas fa-user-shield" style="color:#f87171; margin-right:6px;"></i> Usuários Bloqueados no Momento</span>
                            </h4>
                            <div style="display:flex; flex-direction:column; gap:8px;">
                                ${bloqueadosHtml}
                            </div>
                        </div>

                        <div class="saude-card">
                            <h4>
                                <span><i class="fas fa-broom" style="color:#fbbf24; margin-right:6px;"></i> Política de Retenção de Logs (Info)</span>
                                <span style="font-size:0.7rem; color:#64748b;">Exclusivo SuperAdmin</span>
                            </h4>
                            <p style="margin:0; font-size:0.8rem; color:#94a3b8; line-height:1.45;">
                                Remove apenas registros rotineiros de nível <strong>Info</strong> antigos para manter a tabela <code>logs_exclusao</code> leve. Eventos <strong>Alerta</strong>, <strong>Crítico</strong> e todas as <strong>Assinaturas Digitais</strong> são preservados permanentemente.
                            </p>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 12px;">
                                    <span style="font-size:0.72rem; color:#94a3b8; display:block;">Logs Info &gt; 180 dias</span>
                                    <strong style="font-size:1.15rem; color:#fbbf24;">${ret180.toLocaleString('pt-BR')}</strong>
                                </div>
                                <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 12px;">
                                    <span style="font-size:0.72rem; color:#94a3b8; display:block;">Logs Info &gt; 90 dias</span>
                                    <strong style="font-size:1.15rem; color:#cbd5e1;">${ret90.toLocaleString('pt-BR')}</strong>
                                </div>
                            </div>
                            ${isSuper ? `
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <button type="button" class="btn-purge" ${ret180 === 0 ? 'disabled' : ''} onclick="window.executarExpurgoLogsInfo(180, ${ret180})">
                                        <i class="fas fa-broom"></i> Limpar Info &gt; 180 dias (${ret180})
                                    </button>
                                    <button type="button" class="btn-purge" ${ret90 === 0 ? 'disabled' : ''} onclick="window.executarExpurgoLogsInfo(90, ${ret90})">
                                        <i class="fas fa-broom"></i> Limpar Info &gt; 90 dias (${ret90})
                                    </button>
                                </div>
                            ` : '<div style="font-size:0.75rem; color:#64748b;">Somente o perfil SuperAdmin pode executar limpeza de retenção.</div>'}
                        </div>
                    </div>
                </div>
            `;
        } catch (err) {
            console.error('[SAÚDE] Erro:', err);
            container.innerHTML = `<div style="background:#1e293b; border:1px solid rgba(239,68,68,0.4); border-radius:10px; padding:22px; color:#fca5a5; text-align:center;">
                <i class="fas fa-exclamation-triangle" style="font-size:1.4rem; display:block; margin-bottom:6px;"></i>
                Erro ao carregar Saúde do Sistema: ${esc(err.message || err)}
            </div>`;
        }
    };

    window.desbloquearPinPelaSaude = async function(userId, username) {
        if (!window.currentUser || window.currentUser.role !== 'SuperAdmin') return;
        const ok = typeof window.confirmarAcaoSGC === 'function'
            ? await window.confirmarAcaoSGC({
                titulo: 'Desbloquear / Resetar PIN?',
                texto: `Deseja desbloquear e resetar o PIN de assinatura de ${username}? Ele poderá criar um novo PIN em Meu Perfil.`,
                textoConfirmar: 'Desbloquear PIN',
                icone: 'warning',
                corConfirmar: '#0284c7'
            })
            : confirm(`Desbloquear PIN de ${username}?`);
        if (!ok) return;

        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_resetar_pin_assinatura_admin', {
                p_admin_id: Number(window.currentUser.id),
                p_usuario_alvo_id: Number(userId)
            });
            if (error) throw error;
            if (!data || !data.ok) throw new Error((data && data.erro) || 'Falha ao desbloquear PIN.');
            notificar(`PIN de ${username} desbloqueado com sucesso!`, 'success');
            await window.renderizarPainelSaudeSistema();
        } catch (e) {
            notificar('Erro ao desbloquear PIN: ' + (e.message || e), 'error');
        }
    };

    window.executarExpurgoLogsInfo = async function(dias, qtdEstimada) {
        if (!window.currentUser || window.currentUser.role !== 'SuperAdmin') {
            notificar('Operação exclusiva para SuperAdmin.', 'error');
            return;
        }
        const ok = typeof window.confirmarAcaoSGC === 'function'
            ? await window.confirmarAcaoSGC({
                titulo: `Expurgar logs Info com mais de ${dias} dias?`,
                texto: `Serão removidos aproximadamente ${qtdEstimada} registros de nível Info. Todos os alertas, exclusões críticas e assinaturas digitais permanecerão intactos.`,
                textoConfirmar: 'Confirmar Limpeza',
                textoCancelar: 'Cancelar',
                icone: 'warning',
                corConfirmar: '#d97706'
            })
            : confirm(`Remover ~${qtdEstimada} logs Info com mais de ${dias} dias?`);
        if (!ok) return;

        try {
            const { data, error } = await window.supabaseClient.rpc('sgc_expurgar_logs_info_antigos', {
                p_admin_id: Number(window.currentUser.id),
                p_dias: Number(dias)
            });
            if (error) throw error;
            if (!data || !data.ok) throw new Error((data && data.erro) || 'Não foi possível executar a limpeza.');
            notificar(`Limpeza concluída: ${data.removidos} log(s) Info removidos.`, 'success');
            await window.renderizarPainelSaudeSistema();
        } catch (e) {
            notificar('Erro no expurgo: ' + (e.message || e), 'error');
        }
    };
})();
