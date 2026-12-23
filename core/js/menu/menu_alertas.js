// ==================== core/js/menu/menu_alertas.js ====================

window.__aniversariantesHojeCache = [];

window.toggleTopAlerts = function(event) {
    event.stopPropagation();
    if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
    if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();

    const menu = document.getElementById('topAlertsMenu');
    const btn = event.currentTarget;
    if (menu) {
        menu.classList.toggle('show');
        btn.classList.toggle('active', menu.classList.contains('show'));
    }
};

window.fecharTopAlerts = function() {
    const menu = document.getElementById('topAlertsMenu');
    const btn = document.querySelector('.btn-top-alerts');
    if (menu) menu.classList.remove('show');
    if (btn) btn.classList.remove('active');
};

window.aoClicarAlertaAniversariantes = function() {
    window.fecharTopAlerts();
    const permitidosIds = new Set((window.__menusPermitidosAtual || []).map(m => m.id));
    if (permitidosIds.has('rh_colaboradores')) {
        window.navegarPara('rh_colaboradores');
        return;
    }

    const lista = window.__aniversariantesHojeCache || [];
    if (lista.length > 0) {
        const texto = lista.map(c => c.funcao ? `${c.nome} (${c.funcao})` : c.nome).join(' • ');
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(`Aniversariantes de hoje: ${texto}`, 'info', 6000);
        } else {
            alert(`Aniversariantes de hoje:\n\n${lista.map(c => `• ${c.nome}${c.funcao ? ' - ' + c.funcao : ''}`).join('\n')}`);
        }
    }
};

window.carregarAlertasSistema = async function(mostrarFeedback = false) {
    const badge = document.getElementById('topAlertsBadge');
    const listEl = document.getElementById('topAlertsList');
    if (!badge || !listEl) return;

    const btnRefresh = document.querySelector('.btn-refresh-alerts i');
    if (btnRefresh) btnRefresh.classList.add('fa-spin');

    const permitidosIds = new Set((window.__menusPermitidosAtual || []).map(m => m.id));
    const alertas = [];

    try {
        // 1. Aniversariantes do Dia (usa db.getColaboradores para respeitar tabela e filial)
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            try {
                const colabsAniv = await db.getColaboradores();
                const hoje = new Date();
                const diaHoje = String(hoje.getDate()).padStart(2, '0');
                const mesHoje = String(hoje.getMonth() + 1).padStart(2, '0');

                const aniversariantes = (colabsAniv || [])
                    .filter(c => {
                        const st = String(c.status || 'Ativo').trim().toLowerCase();
                        if (st === 'inativo' || st === 'desligado') return false;
                        if (!c.data_nascimento) return false;

                        const raw = String(c.data_nascimento).trim();
                        let dia = '', mes = '';

                        if (raw.includes('-')) {
                            const partes = raw.slice(0, 10).split('-');
                            mes = partes[1];
                            dia = partes[2];
                        } else if (raw.includes('/')) {
                            const partes = raw.slice(0, 10).split('/');
                            dia = partes[0];
                            mes = partes[1];
                        }

                        return dia === diaHoje && mes === mesHoje;
                    })
                    .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

                window.__aniversariantesHojeCache = aniversariantes;

                if (aniversariantes.length === 1) {
                    const aniv = aniversariantes[0];
                    alertas.push({
                        tipo: 'birthday',
                        icon: 'fas fa-birthday-cake',
                        titulo: `Aniversariante: ${aniv.nome}`,
                        subtitulo: aniv.funcao ? `${aniv.funcao} • Parabéns pelo seu dia!` : 'Parabéns pelo seu dia!',
                        onClick: 'aoClicarAlertaAniversariantes()'
                    });
                } else if (aniversariantes.length > 1) {
                    const nomes = aniversariantes.map(c => c.nome).join(', ');
                    const resumoNomes = nomes.length > 70 ? nomes.slice(0, 67) + '...' : nomes;
                    alertas.push({
                        tipo: 'birthday',
                        icon: 'fas fa-birthday-cake',
                        titulo: `${aniversariantes.length} aniversariantes hoje!`,
                        subtitulo: resumoNomes,
                        onClick: 'aoClicarAlertaAniversariantes()'
                    });
                }
            } catch (e) {
                console.warn('[Alertas] Erro ao buscar aniversariantes:', e);
            }
        }

        // 2. Alerta de Licenças AET vencidas ou vencendo em 15 dias
        if (permitidosIds.has('frota_licencas') && typeof db !== 'undefined' && typeof db.getAets === 'function') {
            try {
                const aets = await db.getAets();
                const hoje = new Date();
                hoje.setHours(0, 0, 0, 0);
                let vencidas = 0;
                let vencendo = 0;

                (aets || []).forEach(a => {
                    const dataVal = a.data_validade || a.validade || a.vencimento;
                    if (!dataVal) return;
                    const dt = new Date(String(dataVal).slice(0, 10) + 'T00:00:00');
                    if (isNaN(dt.getTime())) return;
                    const diffDias = Math.ceil((dt - hoje) / (1000 * 60 * 60 * 24));
                    if (diffDias < 0) vencidas++;
                    else if (diffDias <= 15) vencendo++;
                });

                if (vencidas > 0) {
                    alertas.push({
                        tipo: 'danger',
                        icon: 'fas fa-id-card',
                        titulo: `${vencidas} licença(s) AET vencida(s)`,
                        subtitulo: 'Clique para verificar em Gestão de Frotas › Licenças',
                        rota: 'frota_licencas'
                    });
                }
                if (vencendo > 0) {
                    alertas.push({
                        tipo: 'warning',
                        icon: 'fas fa-clock',
                        titulo: `${vencendo} licença(s) AET vencem em até 15 dias`,
                        subtitulo: 'Providencie a renovação preventiva',
                        rota: 'frota_licencas'
                    });
                }
            } catch (e) { /* silencioso */ }
        }

        // 3. Alerta de Estoque Mínimo no Almoxarifado
        if (permitidosIds.has('almoxarifado') && typeof db !== 'undefined' && typeof db.getPecas === 'function') {
            try {
                const pecas = await db.getPecas();
                const criticas = (pecas || []).filter(p => {
                    const qtd = parseFloat(p.quantidade || 0);
                    const min = parseFloat(p.estoque_minimo || 0);
                    return min > 0 && qtd <= min;
                });

                if (criticas.length > 0) {
                    alertas.push({
                        tipo: 'warning',
                        icon: 'fas fa-boxes',
                        titulo: `${criticas.length} item(ns) no estoque mínimo`,
                        subtitulo: 'Clique para abrir o Almoxarifado',
                        rota: 'almoxarifado'
                    });
                }
            } catch (e) { /* silencioso */ }
        }

        if (alertas.length > 0) {
            badge.textContent = alertas.length > 9 ? '9+' : String(alertas.length);
            badge.style.display = 'flex';
            listEl.innerHTML = alertas.map(a => {
                const acaoClique = a.onClick ? a.onClick : `fecharTopAlerts(); navegarPara('${a.rota}');`;
                const estiloIcone = a.tipo === 'birthday'
                    ? 'style="background: rgba(236, 72, 153, 0.16); color: #f472b6;"'
                    : '';
                return `
                    <button class="top-alert-item alert-${a.tipo}" onclick="${acaoClique}">
                        <div class="alert-item-icon" ${estiloIcone}><i class="${a.icon}"></i></div>
                        <div class="alert-item-body">
                            <strong>${a.titulo}</strong>
                            <span>${a.subtitulo}</span>
                        </div>
                    </button>
                `;
            }).join('');
        } else {
            badge.style.display = 'none';
            listEl.innerHTML = `
                <div class="alert-empty">
                    <i class="fas fa-check-circle"></i>
                    <span>Nenhuma pendência crítica no momento.</span>
                </div>
            `;
        }

        if (mostrarFeedback && typeof window.mostrarToast === 'function') {
            window.mostrarToast('Central de alertas atualizada.', 'info', 2000);
        }
    } finally {
        if (btnRefresh) btnRefresh.classList.remove('fa-spin');
    }
};