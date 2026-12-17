// ==================== modules/gerencial/reuniao_resultados/reuniao_resultados.js ====================

// Registro extensível para plugar os dados reais de cada setor nas Partes 2 a 7:
// Exemplo futuro: window.RR_DATA_PROVIDERS.ssma = async (ctx) => ({ kpis: [...], charts: [...], table: {...} });
window.RR_DATA_PROVIDERS = window.RR_DATA_PROVIDERS || {};

window.RR_SLIDES_DEF = [
    {
        id: 'resumo',
        titulo: 'Capa & Resumo Executivo',
        curto: 'Resumo',
        subtitulo: 'Visão consolidada de todas as áreas com semáforo Meta × Realizado',
        icon: 'fas fa-chart-pie',
        accent: '#3b82f6'
    },
    {
        id: 'ssma',
        titulo: 'SSMA',
        curto: 'SSMA',
        subtitulo: 'Segurança, saúde ocupacional (ASO/NRs), DDS, inspeções, EPIs e meio ambiente',
        icon: 'fas fa-hard-hat',
        accent: '#10b981'
    },
    {
        id: 'rh',
        titulo: 'RH (Pessoas)',
        curto: 'RH',
        subtitulo: 'Efetivo, admissões × desligamentos, absenteísmo (> 7d e INSS ≥ 15d), banco de horas e férias',
        icon: 'fas fa-users',
        accent: '#a855f7'
    },
    {
        id: 'operacional',
        titulo: 'Operacional & Produção',
        curto: 'Operacional',
        subtitulo: 'Produção, faturamento, entregáveis, fazendas/UPs, gruas, SLA e QDP-DIF',
        icon: 'fas fa-tractor',
        accent: '#f59e0b'
    },
    {
        id: 'logistica_campo',
        titulo: 'Logística & Campo',
        curto: 'Logística',
        subtitulo: 'Escala, troca de turno, disponibilidade de conjuntos, abastecimento e baterias de campo',
        icon: 'fas fa-truck',
        accent: '#06b6d4'
    },
    {
        id: 'manutencao',
        titulo: 'Manutenção & DM',
        curto: 'Manutenção',
        subtitulo: 'Disponibilidade Mecânica (DM), ordens de serviço, borracharia e top ofensores',
        icon: 'fas fa-tools',
        accent: '#f97316'
    },
    {
        id: 'frotas_almox',
        titulo: 'Frotas & Almoxarifado',
        curto: 'Frotas/Almox',
        subtitulo: 'Licenças e AETs, engates, multas, estoque mínimo e entregas/requisições',
        icon: 'fas fa-boxes',
        accent: '#6366f1'
    },
    {
        id: 'perdas_fechamento',
        titulo: 'Perdas, Controladoria & Plano de Ação',
        curto: 'Fechamento',
        subtitulo: 'Perdas consolidadas, ocorrências, custos e encaminhamentos da reunião',
        icon: 'fas fa-hand-holding-usd',
        accent: '#ef4444'
    }
];

// =================================================================
// UTILITÁRIOS SEGUROS DE DATA E TEXTO (IMUNE A FUSO UTC-3)
// =================================================================
function rrDateParaIso(dt) {
    if (!dt || !(dt instanceof Date) || isNaN(dt.getTime())) return '';
    const ano = dt.getFullYear();
    const mes = String(dt.getMonth() + 1).padStart(2, '0');
    const dia = String(dt.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function rrNormalizarIso(valor) {
    if (!valor) return '';
    const texto = String(valor).trim();
    const mIso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (mIso) return `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
    const mBr = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (mBr) return `${mBr[3]}-${mBr[2]}-${mBr[1]}`;
    return '';
}

function rrFormatarDataBr(isoStr) {
    const iso = rrNormalizarIso(isoStr);
    if (!iso) return '-';
    const [a, m, d] = iso.split('-');
    return `${d}/${m}/${a}`;
}

function rrEscapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// =================================================================
// ESTADO E CONTROLADOR PRINCIPAL
// =================================================================
window.RR = {
    slideIdx: 0,
    modoApresentacao: false,
    atalhoPeriodo: 'MES_ATUAL',
    dataInicio: '',
    dataFim: '',
    filialId: 'TODAS',
    filialNome: 'Todas as Filiais',
    isGlobalAdmin: false,
    cache: {},
    charts: [],
    autoplaySeg: 0,
    autoplayTimer: null,
    renderSeq: 0,
    STORAGE_NOTES: 'sgc_rr_notas_draft_v1',
    STORAGE_ACOES: 'sgc_rr_acoes_draft_v1',

    // ---------- Helpers de layout ----------
    obterSlideAtual() {
        return window.RR_SLIDES_DEF[this.slideIdx] || window.RR_SLIDES_DEF[0];
    },

    estaAtivoNoDom() {
        return !!document.getElementById('rrRoot');
    },

    verificarLimpeza() {
        if (!this.estaAtivoNoDom()) {
            document.body.classList.remove('rr-present-mode');
            this.modoApresentacao = false;
            this.pararAutoplay();
            this.disposeCharts();
            return false;
        }
        return true;
    },

    disposeCharts() {
        (this.charts || []).forEach(c => {
            try { c.dispose(); } catch (e) { /* ignora */ }
        });
        this.charts = [];
    },

    resizeCharts() {
        (this.charts || []).forEach(c => {
            try { c.resize(); } catch (e) { /* ignora */ }
        });
    },

    // ---------- Contexto de filial ----------
    async carregarFiliais() {
        const select = document.getElementById('rrFilial');
        if (!select) return;

        const u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : null;
        this.isGlobalAdmin = !!(u && (u.role === 'SuperAdmin' || u.filial_id === null || u.is_global_session === true));
        const nomeFilialAtual = (u && u.filiais && u.filiais.nome) ? u.filiais.nome : 'Filial Atual';

        if (!this.isGlobalAdmin && u && u.filial_id !== undefined && u.filial_id !== null) {
            select.innerHTML = `<option value="${rrEscapeHtml(u.filial_id)}">${rrEscapeHtml(nomeFilialAtual)}</option>`;
            select.value = String(u.filial_id);
            select.disabled = true;
            this.filialId = String(u.filial_id);
            this.filialNome = nomeFilialAtual;
            return;
        }

        select.disabled = false;
        let opcoes = '<option value="TODAS">Todas as Filiais</option>';

        try {
            if (window.supabaseClient) {
                const { data, error } = await window.supabaseClient
                    .from('filiais')
                    .select('id, nome')
                    .order('nome', { ascending: true });
                if (!error && Array.isArray(data) && data.length > 0) {
                    data.forEach(f => {
                        opcoes += `<option value="${rrEscapeHtml(f.id)}">${rrEscapeHtml(f.nome)}</option>`;
                    });
                }
            }
        } catch (e) {
            console.warn('[Reunião de Resultados] Não foi possível listar filiais:', e);
        }

        select.innerHTML = opcoes;
        const existe = Array.from(select.options).some(opt => opt.value === String(this.filialId));
        if (!existe) {
            this.filialId = 'TODAS';
            this.filialNome = 'Todas as Filiais';
        }
        select.value = this.filialId;
        this.filialNome = select.options[select.selectedIndex]?.text || 'Todas as Filiais';
    },

    // ---------- Período e filtros ----------
    calcularIntervaloAtalho(atalho) {
        const hoje = new Date();
        if (atalho === 'ULTIMOS_7') {
            return {
                ini: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6)),
                fim: rrDateParaIso(hoje)
            };
        }
        if (atalho === 'MES_ANTERIOR') {
            return {
                ini: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)),
                fim: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth(), 0))
            };
        }
        if (atalho === 'ULTIMOS_30') {
            return {
                ini: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29)),
                fim: rrDateParaIso(hoje)
            };
        }
        if (atalho === 'ANO_ATUAL') {
            return {
                ini: rrDateParaIso(new Date(hoje.getFullYear(), 0, 1)),
                fim: rrDateParaIso(hoje)
            };
        }
        // MES_ATUAL
        return {
            ini: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)),
            fim: rrDateParaIso(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0))
        };
    },

    aplicarAtalhoPeriodo(atalho, renderizar = true) {
        this.atalhoPeriodo = atalho;
        const { ini, fim } = this.calcularIntervaloAtalho(atalho);
        this.dataInicio = ini;
        this.dataFim = fim;

        ['ULTIMOS_7', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30', 'ANO_ATUAL'].forEach(k => {
            const el = document.getElementById('rrPill_' + k);
            if (el) el.classList.toggle('active', k === atalho);
        });

        const elIni = document.getElementById('rrDataInicio');
        const elFim = document.getElementById('rrDataFim');
        if (elIni) elIni.value = ini;
        if (elFim) elFim.value = fim;

        this.atualizarHudContexto();
        if (renderizar) {
            this.cache = {};
            this.renderizarSlideAtual();
        }
    },

    onMudarDataManual() {
        const elIni = document.getElementById('rrDataInicio');
        const elFim = document.getElementById('rrDataFim');
        const ini = rrNormalizarIso(elIni?.value || '');
        const fim = rrNormalizarIso(elFim?.value || '');
        if (!ini || !fim) return;

        if (ini > fim) {
            this.dataInicio = fim;
            this.dataFim = ini;
            if (elIni) elIni.value = fim;
            if (elFim) elFim.value = ini;
        } else {
            this.dataInicio = ini;
            this.dataFim = fim;
        }

        this.atalhoPeriodo = 'PERSONALIZADO';
        ['ULTIMOS_7', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30', 'ANO_ATUAL'].forEach(k => {
            const el = document.getElementById('rrPill_' + k);
            if (el) el.classList.remove('active');
        });

        this.cache = {};
        this.atualizarHudContexto();
        this.renderizarSlideAtual();
    },

    onMudarFilial() {
        const select = document.getElementById('rrFilial');
        if (!select) return;
        this.filialId = select.value;
        this.filialNome = select.options[select.selectedIndex]?.text || 'Todas as Filiais';
        this.cache = {};
        this.atualizarHudContexto();
        this.renderizarSlideAtual();
    },

    atualizarHudContexto() {
        const hud = document.getElementById('rrHudContexto');
        if (hud) {
            hud.textContent = `${rrFormatarDataBr(this.dataInicio)} a ${rrFormatarDataBr(this.dataFim)} • ${this.filialNome}`;
        }
    },

    atualizarSlideAtual() {
        const slide = this.obterSlideAtual();
        const keyPrefix = slide.id + '|';
        Object.keys(this.cache).forEach(k => {
            if (k.startsWith(keyPrefix)) delete this.cache[k];
        });
        this.renderizarSlideAtual(true);
    },

    // ---------- Navegação entre slides ----------
    renderizarNavegacao() {
        const tabsEl = document.getElementById('rrTabsNav');
        const dotsEl = document.getElementById('rrDotsNav');
        const counterEl = document.getElementById('rrSlideCounter');
        const btnPrev = document.getElementById('rrBtnPrev');
        const btnNext = document.getElementById('rrBtnNext');

        if (tabsEl) {
            tabsEl.innerHTML = window.RR_SLIDES_DEF.map((s, idx) => `
                <button type="button"
                        role="tab"
                        aria-selected="${idx === this.slideIdx}"
                        class="rr-tab ${idx === this.slideIdx ? 'active' : ''}"
                        style="--tab-accent: ${s.accent};"
                        onclick="window.RR.irParaSlide(${idx})">
                    <span class="rr-tab-num">${idx + 1}</span>
                    <i class="${s.icon}" style="color: ${idx === this.slideIdx ? s.accent : '#94a3b8'};"></i>
                    <span>${rrEscapeHtml(s.curto)}</span>
                </button>
            `).join('');

            const abaAtiva = tabsEl.querySelector('.rr-tab.active');
            if (abaAtiva) {
                abaAtiva.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            }
        }

        if (dotsEl) {
            dotsEl.innerHTML = window.RR_SLIDES_DEF.map((s, idx) => `
                <button type="button"
                        class="rr-dot ${idx === this.slideIdx ? 'active' : ''}"
                        style="--dot-accent: ${s.accent};"
                        title="${idx + 1}. ${rrEscapeHtml(s.titulo)}"
                        onclick="window.RR.irParaSlide(${idx})">
                    ${idx + 1}
                </button>
            `).join('');
        }

        if (counterEl) {
            counterEl.textContent = `${this.slideIdx + 1} / ${window.RR_SLIDES_DEF.length}`;
        }

        if (btnPrev) btnPrev.disabled = this.slideIdx === 0 && !this.modoApresentacao;
        if (btnNext) btnNext.disabled = this.slideIdx === window.RR_SLIDES_DEF.length - 1 && !this.modoApresentacao;
    },

    irParaSlide(idx) {
        const total = window.RR_SLIDES_DEF.length;
        if (idx < 0) idx = this.modoApresentacao ? total - 1 : 0;
        if (idx >= total) idx = this.modoApresentacao ? 0 : total - 1;
        this.slideIdx = idx;
        this.renderizarNavegacao();
        this.atualizarConteudoNotas();
        this.renderizarSlideAtual();
    },

    irParaSlidePorId(slideId) {
        const idx = window.RR_SLIDES_DEF.findIndex(s => s.id === slideId);
        if (idx >= 0) this.irParaSlide(idx);
    },

    irParaAnterior() {
        this.irParaSlide(this.slideIdx - 1);
    },

    irParaProximo() {
        this.irParaSlide(this.slideIdx + 1);
    },

    // ---------- Modo Apresentação (Tela Cheia) ----------
    entrarModoApresentacao() {
        if (!this.estaAtivoNoDom()) return;
        this.modoApresentacao = true;
        document.body.classList.add('rr-present-mode');
        this.renderizarNavegacao();
        this.atualizarHudContexto();

        try {
            if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                document.documentElement.requestFullscreen().catch(() => { /* fallback CSS */ });
            }
        } catch (e) { /* fallback CSS */ }

        setTimeout(() => this.resizeCharts(), 180);
    },

    sairModoApresentacao() {
        this.modoApresentacao = false;
        document.body.classList.remove('rr-present-mode');
        this.renderizarNavegacao();

        try {
            if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(() => { /* silencioso */ });
            }
        } catch (e) { /* silencioso */ }

        setTimeout(() => this.resizeCharts(), 180);
    },

    alternarModoApresentacao() {
        if (this.modoApresentacao) this.sairModoApresentacao();
        else this.entrarModoApresentacao();
    },

    // ---------- Autoplay (opcional para TV/reunião) ----------
    definirAutoplay(segStr) {
        const seg = parseInt(segStr, 10) || 0;
        this.autoplaySeg = seg;
        this.pararAutoplay();

        const icon = document.getElementById('rrAutoplayIcon');
        if (icon) icon.className = seg > 0 ? 'fas fa-pause' : 'fas fa-play';

        if (seg > 0) {
            this.autoplayTimer = setInterval(() => {
                if (!this.verificarLimpeza()) return;
                const prox = (this.slideIdx + 1) % window.RR_SLIDES_DEF.length;
                this.irParaSlide(prox);
            }, seg * 1000);
        }
    },

    pararAutoplay() {
        if (this.autoplayTimer) {
            clearInterval(this.autoplayTimer);
            this.autoplayTimer = null;
        }
        const icon = document.getElementById('rrAutoplayIcon');
        if (icon) icon.className = 'fas fa-play';
        const sel = document.getElementById('rrAutoplaySelect');
        if (sel && this.autoplaySeg === 0) sel.value = '0';
    },

    // ---------- Notas / Pauta local por slide ----------
    lerMapaNotas() {
        try {
            return JSON.parse(localStorage.getItem(this.STORAGE_NOTES) || '{}');
        } catch (e) {
            return {};
        }
    },

    chaveNotaAtual() {
        const slide = this.obterSlideAtual();
        return `${slide.id}::${this.dataInicio}::${this.dataFim}::${this.filialId}`;
    },

    atualizarConteudoNotas() {
        const slide = this.obterSlideAtual();
        const titleEl = document.getElementById('rrNotesTitle');
        const areaEl = document.getElementById('rrNotesTextarea');
        if (titleEl) titleEl.textContent = `Pauta — ${slide.curto}`;
        if (areaEl) {
            const mapa = this.lerMapaNotas();
            areaEl.value = mapa[this.chaveNotaAtual()] || '';
        }
    },

    salvarNotaAtual() {
        const areaEl = document.getElementById('rrNotesTextarea');
        if (!areaEl) return;
        const mapa = this.lerMapaNotas();
        const val = areaEl.value;
        const chave = this.chaveNotaAtual();
        if (val.trim()) mapa[chave] = val;
        else delete mapa[chave];
        try {
            localStorage.setItem(this.STORAGE_NOTES, JSON.stringify(mapa));
        } catch (e) { /* silencioso */ }
    },

    abrirNotas() {
        this.atualizarConteudoNotas();
        const drawer = document.getElementById('rrNotesDrawer');
        if (drawer) drawer.classList.add('open');
    },

    fecharNotas() {
        const drawer = document.getElementById('rrNotesDrawer');
        if (drawer) drawer.classList.remove('open');
    },

    // ---------- Plano de Ação (rascunho local no Slide 8) ----------
    obterAcoesDraft() {
        try {
            const raw = localStorage.getItem(this.STORAGE_ACOES);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (e) { /* usa padrão */ }

        return [
            { id: 'ex1', acao: 'Revisar plano preventivo dos 3 caminhões com maior parada corretiva', responsavel: 'Coord. Manutenção', prazo: rrDateParaIso(new Date()), status: 'Em andamento' },
            { id: 'ex2', acao: 'Concluir reciclagem das NRs pendentes com vencimento em 30 dias', responsavel: 'SSMA', prazo: rrDateParaIso(new Date()), status: 'Pendente' },
            { id: 'ex3', acao: 'Auditar causas de atestados recorrentes acima de 7 dias', responsavel: 'RH', prazo: rrDateParaIso(new Date()), status: 'Concluído' }
        ];
    },

    salvarAcoesDraft(lista) {
        try {
            localStorage.setItem(this.STORAGE_ACOES, JSON.stringify(lista));
        } catch (e) { /* silencioso */ }
    },

    adicionarAcaoDraft() {
        const acaoEl = document.getElementById('rrAcaoTexto');
        const respEl = document.getElementById('rrAcaoResp');
        const prazoEl = document.getElementById('rrAcaoPrazo');

        const acao = (acaoEl?.value || '').trim();
        const responsavel = (respEl?.value || '').trim() || 'A definir';
        const prazo = rrNormalizarIso(prazoEl?.value || '') || rrDateParaIso(new Date());

        if (!acao) {
            if (typeof Swal !== 'undefined') {
                Swal.fire({ icon: 'warning', title: 'Informe a ação', text: 'Descreva o encaminhamento antes de adicionar.', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
            } else {
                alert('Descreva o encaminhamento antes de adicionar.');
            }
            return;
        }

        const lista = this.obterAcoesDraft();
        lista.unshift({
            id: 'a_' + Date.now(),
            acao,
            responsavel,
            prazo,
            status: 'Pendente'
        });
        this.salvarAcoesDraft(lista);
        this.renderizarSlideAtual(true);
    },

    alternarStatusAcaoDraft(id) {
        const ordem = ['Pendente', 'Em andamento', 'Concluído'];
        const lista = this.obterAcoesDraft();
        const item = lista.find(x => x.id === id);
        if (!item) return;
        const pos = ordem.indexOf(item.status);
        item.status = ordem[(pos + 1) % ordem.length];
        this.salvarAcoesDraft(lista);
        this.renderizarSlideAtual(true);
    },

    removerAcaoDraft(id) {
        const lista = this.obterAcoesDraft().filter(x => x.id !== id);
        this.salvarAcoesDraft(lista);
        this.renderizarSlideAtual(true);
    },

    // ---------- Exportação PDF do slide atual ----------
    async exportarSlidePdf() {
        const card = document.getElementById('rrSlideCard');
        if (!card) return;

        if (typeof html2canvas === 'undefined' || typeof window.jspdf === 'undefined') {
            alert('Bibliotecas html2canvas / jsPDF não disponíveis. Recarregue a página.');
            return;
        }

        const slide = this.obterSlideAtual();
        try {
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast('Gerando PDF do slide...', 'info', 2000);
            }
            const canvas = await html2canvas(card, {
                backgroundColor: '#0b1120',
                scale: 2,
                useCORS: true
            });
            const imgData = canvas.toDataURL('image/png');
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF('landscape', 'mm', 'a4');
            const pageW = doc.internal.pageSize.getWidth();
            const pageH = doc.internal.pageSize.getHeight();
            const margin = 8;
            const availW = pageW - margin * 2;
            const availH = pageH - margin * 2;

            let renderW = availW;
            let renderH = (canvas.height * renderW) / canvas.width;
            if (renderH > availH) {
                renderH = availH;
                renderW = (canvas.width * renderH) / canvas.height;
            }
            const posX = (pageW - renderW) / 2;
            const posY = (pageH - renderH) / 2;

            doc.setFillColor(7, 12, 24);
            doc.rect(0, 0, pageW, pageH, 'F');
            doc.addImage(imgData, 'PNG', posX, posY, renderW, renderH);
            doc.save(`Reuniao_Resultados_${slide.id}_${this.dataInicio}_a_${this.dataFim}.pdf`);
        } catch (e) {
            console.error('[Reunião de Resultados] Erro ao exportar PDF:', e);
            alert('Não foi possível gerar o PDF deste slide.');
        }
    },

    // ---------- Carregamento (real via provider ou rascunho) ----------
    async carregarDadosSlide(slideId, forcar = false) {
        const cacheKey = `${slideId}|${this.dataInicio}|${this.dataFim}|${this.filialId}`;
        if (!forcar && this.cache[cacheKey]) {
            return this.cache[cacheKey];
        }

        const provider = window.RR_DATA_PROVIDERS[slideId];
        if (typeof provider === 'function') {
            const payload = await provider({
                dataInicio: this.dataInicio,
                dataFim: this.dataFim,
                filialId: this.filialId,
                filialNome: this.filialNome,
                isGlobalAdmin: this.isGlobalAdmin,
                supabase: window.supabaseClient || null,
                db: typeof db !== 'undefined' ? db : null
            });
            const resultado = { ...payload, isDraft: false };
            this.cache[cacheKey] = resultado;
            return resultado;
        }

        const draft = { ...this.obterDadosRascunho(slideId), isDraft: true };
        this.cache[cacheKey] = draft;
        return draft;
    },

    // ---------- Renderização ----------
    async renderizarSlideAtual(forcar = false) {
        const stage = document.getElementById('rrSlideCard');
        if (!stage) return;

        const seq = ++this.renderSeq;
        const slide = this.obterSlideAtual();
        stage.style.setProperty('--rr-accent', slide.accent);

        this.disposeCharts();
        stage.innerHTML = `
            <div class="rr-loading">
                <i class="fas fa-circle-notch fa-spin" style="font-size: 2rem;"></i>
                <span>Carregando ${rrEscapeHtml(slide.titulo)}...</span>
            </div>
        `;

        let dados;
        try {
            dados = await this.carregarDadosSlide(slide.id, forcar);
        } catch (e) {
            console.error(`[Reunião de Resultados] Erro em ${slide.id}:`, e);
            if (seq !== this.renderSeq) return;
            stage.innerHTML = `
                <div class="rr-loading" style="color: #fca5a5;">
                    <i class="fas fa-exclamation-triangle" style="font-size: 2rem;"></i>
                    <span>Erro ao carregar dados de ${rrEscapeHtml(slide.titulo)}.</span>
                    <button type="button" class="rr-btn" onclick="window.RR.atualizarSlideAtual()">Tentar novamente</button>
                </div>
            `;
            return;
        }

        if (seq !== this.renderSeq || !this.estaAtivoNoDom()) return;

        const badgeOrigem = dados.isDraft
            ? `<span class="rr-draft-badge" title="Valores ilustrativos para aprovação de layout — serão ligados ao Supabase nas próximas partes"><i class="fas fa-flask"></i> Dados de Rascunho</span>`
            : `<span class="rr-live-badge"><i class="fas fa-database"></i> Dados Reais</span>`;

        const headerHtml = `
            <div class="rr-slide-header">
                <div class="rr-slide-title-wrap">
                    <div class="rr-slide-icon" style="color: ${slide.accent}; border-color: ${slide.accent}66; background: ${slide.accent}22;">
                        <i class="${slide.icon}"></i>
                    </div>
                    <div>
                        <div class="rr-slide-kicker">
                            <span>Slide ${this.slideIdx + 1} de ${window.RR_SLIDES_DEF.length}</span>
                        </div>
                        <h3 class="rr-slide-title">${rrEscapeHtml(slide.titulo)}</h3>
                        <p class="rr-slide-subtitle">${rrEscapeHtml(slide.subtitulo)}</p>
                    </div>
                </div>
                <div class="rr-slide-meta">
                    <span class="rr-meta-chip"><i class="fas fa-calendar-day"></i> ${rrFormatarDataBr(this.dataInicio)} — ${rrFormatarDataBr(this.dataFim)}</span>
                    <span class="rr-meta-chip"><i class="fas fa-building"></i> ${rrEscapeHtml(this.filialNome)}</span>
                    ${badgeOrigem}
                </div>
            </div>
        `;

        if (slide.id === 'resumo') {
            stage.innerHTML = headerHtml + this.gerarHtmlResumo(dados);
        } else if (slide.id === 'perdas_fechamento') {
            stage.innerHTML = headerHtml + this.gerarHtmlFechamento(dados);
        } else {
            stage.innerHTML = headerHtml + this.gerarHtmlSetor(dados);
        }

        requestAnimationFrame(() => {
            if (seq !== this.renderSeq || !this.estaAtivoNoDom()) return;
            this.montarGraficos(dados.charts || []);
        });
    },

    gerarBadgeStatus(status) {
        if (status === 'ok') return '<span class="rr-status-badge rr-status-ok"><i class="fas fa-check-circle"></i> No Alvo</span>';
        if (status === 'warn') return '<span class="rr-status-badge rr-status-warn"><i class="fas fa-exclamation-triangle"></i> Atenção</span>';
        if (status === 'bad') return '<span class="rr-status-badge rr-status-bad"><i class="fas fa-times-circle"></i> Crítico</span>';
        return '<span class="rr-status-badge rr-status-neutral">Em análise</span>';
    },

    gerarDelta(deltaStr, positivoEhBom = true) {
        if (!deltaStr) return '';
        const up = deltaStr.startsWith('+');
        const down = deltaStr.startsWith('-');
        let cls = 'flat';
        let icon = 'fa-minus';
        if (up) {
            cls = positivoEhBom ? 'pos' : 'neg';
            icon = 'fa-arrow-up';
        } else if (down) {
            cls = positivoEhBom ? 'neg' : 'pos';
            icon = 'fa-arrow-down';
        }
        return `<span class="rr-delta ${cls}"><i class="fas ${icon}"></i> ${rrEscapeHtml(deltaStr)}</span>`;
    },

    corStatus(status, fallback) {
        if (status === 'ok') return '#10b981';
        if (status === 'warn') return '#f59e0b';
        if (status === 'bad') return '#ef4444';
        return fallback || '#60a5fa';
    },

    gerarHtmlResumo(dados) {
        const cards = dados.setores || [];
        const okCount = cards.filter(c => c.status === 'ok').length;
        const warnCount = cards.filter(c => c.status === 'warn').length;
        const badCount = cards.filter(c => c.status === 'bad').length;

        const cardsHtml = cards.map(c => {
            const fillCor = this.corStatus(c.status, c.accent);
            const pct = Math.max(0, Math.min(100, Number(c.progresso || 0)));
            return `
                <button type="button" class="rr-sector-card" style="--card-accent: ${c.accent};" onclick="window.RR.irParaSlidePorId('${c.slideId}')">
                    <div class="rr-sector-card-top">
                        <span class="rr-sector-name">
                            <i class="${c.icon}" style="color: ${c.accent};"></i> ${rrEscapeHtml(c.nome)}
                        </span>
                        ${this.gerarBadgeStatus(c.status)}
                    </div>
                    <div class="rr-sector-value">${rrEscapeHtml(c.valor)}</div>
                    <div class="rr-sector-metric-label">${rrEscapeHtml(c.label)} • Meta: <strong>${rrEscapeHtml(c.meta)}</strong></div>
                    <div class="rr-progress-track">
                        <div class="rr-progress-fill" style="width: ${pct}%; background: ${fillCor};"></div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.72rem; color:#94a3b8;">
                        ${this.gerarDelta(c.delta, c.positivoEhBom !== false)}
                        <span>Abrir slide <i class="fas fa-arrow-right"></i></span>
                    </div>
                </button>
            `;
        }).join('');

        const chartsHtml = this.gerarHtmlContainerGraficos(dados.charts || []);

        return `
            <div class="rr-exec-banner">
                <div>
                    <h3>Panorama Executivo da Operação</h3>
                    <p>Clique em qualquer card abaixo para avançar direto aos detalhes da área durante a reunião.</p>
                </div>
                <div class="rr-exec-counters">
                    <div class="rr-exec-pill" style="border-color: rgba(16,185,129,0.45);">
                        <strong style="color:#4ade80;">${okCount}</strong>
                        <span>No Alvo</span>
                    </div>
                    <div class="rr-exec-pill" style="border-color: rgba(245,158,11,0.45);">
                        <strong style="color:#fbbf24;">${warnCount}</strong>
                        <span>Atenção</span>
                    </div>
                    <div class="rr-exec-pill" style="border-color: rgba(239,68,68,0.45);">
                        <strong style="color:#f87171;">${badCount}</strong>
                        <span>Crítico</span>
                    </div>
                </div>
            </div>
            <div class="rr-summary-grid">${cardsHtml}</div>
            ${chartsHtml}
        `;
    },

    gerarHtmlKpis(kpis) {
        if (!kpis || kpis.length === 0) return '';
        const cards = kpis.map(k => {
            const cor = this.corStatus(k.status, k.color);
            const prog = (typeof k.progresso === 'number')
                ? `<div class="rr-progress-track"><div class="rr-progress-fill" style="width:${Math.max(0, Math.min(100, k.progresso))}%; background:${cor};"></div></div>`
                : '';
            return `
                <div class="rr-kpi-card" style="--kpi-color: ${cor};">
                    <div class="rr-kpi-top">
                        <span class="rr-kpi-label">${rrEscapeHtml(k.label)}</span>
                        ${this.gerarBadgeStatus(k.status)}
                    </div>
                    <div class="rr-kpi-value">${rrEscapeHtml(k.valor)}</div>
                    ${prog}
                    <div class="rr-kpi-footer">
                        <span>${rrEscapeHtml(k.referencia || '')}</span>
                        ${this.gerarDelta(k.delta, k.positivoEhBom !== false)}
                    </div>
                </div>
            `;
        }).join('');
        return `<div class="rr-kpi-grid">${cards}</div>`;
    },

    gerarHtmlContainerGraficos(charts) {
        if (!charts || charts.length === 0) return '';
        const single = charts.length === 1 ? 'single' : '';
        const items = charts.map((c, idx) => `
            <div class="rr-panel">
                <div class="rr-panel-head">
                    <div>
                        <h4><i class="${c.icon || 'fas fa-chart-bar'}" style="color: ${c.color || '#60a5fa'};"></i> ${rrEscapeHtml(c.titulo)}</h4>
                        ${c.subtitulo ? `<p>${rrEscapeHtml(c.subtitulo)}</p>` : ''}
                    </div>
                </div>
                <div id="rrChart_${idx}" class="rr-chart-box" style="${c.height ? `height:${c.height}px;` : ''}"></div>
            </div>
        `).join('');
        return `<div class="rr-charts-grid ${single}">${items}</div>`;
    },

    gerarHtmlTabela(table) {
        if (!table || !Array.isArray(table.headers)) return '';
        const ths = table.headers.map(h => `<th>${rrEscapeHtml(h)}</th>`).join('');
        const rows = (table.rows || []).map(r => {
            const tds = r.map(cell => {
                if (cell && typeof cell === 'object' && cell.badge) {
                    return `<td>${this.gerarBadgeStatus(cell.badge)}</td>`;
                }
                return `<td>${rrEscapeHtml(cell)}</td>`;
            }).join('');
            return `<tr>${tds}</tr>`;
        }).join('');

        return `
            <div class="rr-panel">
                <div class="rr-panel-head">
                    <div>
                        <h4><i class="fas fa-clipboard-list" style="color: #60a5fa;"></i> ${rrEscapeHtml(table.titulo || 'Destaques e Pendências')}</h4>
                        ${table.subtitulo ? `<p>${rrEscapeHtml(table.subtitulo)}</p>` : ''}
                    </div>
                </div>
                <div class="rr-table-wrap">
                    <table class="rr-table">
                        <thead><tr>${ths}</tr></thead>
                        <tbody>${rows || `<tr><td colspan="${table.headers.length}" style="text-align:center; color:#94a3b8;">Nenhum registro neste período.</td></tr>`}</tbody>
                    </table>
                </div>
            </div>
        `;
    },

    gerarHtmlSetor(dados) {
        return `
            ${this.gerarHtmlKpis(dados.kpis)}
            ${this.gerarHtmlContainerGraficos(dados.charts)}
            ${this.gerarHtmlTabela(dados.table)}
        `;
    },

    gerarHtmlFechamento(dados) {
        const acoes = this.obterAcoesDraft();
        const emAberto = acoes.filter(a => a.status !== 'Concluído').length;
        const kpisAjustados = (dados.kpis || []).map(k =>
            k.id === 'acoes_abertas' ? { ...k, valor: String(emAberto) } : k
        );

        const badgeAcao = (status) => {
            if (status === 'Concluído') return '<span class="rr-status-badge rr-status-ok">Concluído</span>';
            if (status === 'Em andamento') return '<span class="rr-status-badge rr-status-warn">Em andamento</span>';
            return '<span class="rr-status-badge rr-status-bad">Pendente</span>';
        };

        const rowsHtml = acoes.map(a => `
            <tr>
                <td>${rrEscapeHtml(a.acao)}</td>
                <td>${rrEscapeHtml(a.responsavel)}</td>
                <td>${rrFormatarDataBr(a.prazo)}</td>
                <td>
                    <button type="button" onclick="window.RR.alternarStatusAcaoDraft('${rrEscapeHtml(a.id)}')" style="background:transparent; border:none; padding:0; cursor:pointer;" title="Clique para alternar o status">
                        ${badgeAcao(a.status)}
                    </button>
                </td>
                <td style="text-align:right;">
                    <button type="button" class="rr-icon-btn del" onclick="window.RR.removerAcaoDraft('${rrEscapeHtml(a.id)}')" title="Remover ação">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `).join('');

        return `
            ${this.gerarHtmlKpis(kpisAjustados)}
            ${this.gerarHtmlContainerGraficos(dados.charts)}
            <div class="rr-panel">
                <div class="rr-panel-head">
                    <div>
                        <h4><i class="fas fa-tasks" style="color: #60a5fa;"></i> Plano de Ação / Encaminhamentos (Rascunho Local)</h4>
                        <p>Clique no status para avançar (Pendente → Em andamento → Concluído). Na Parte 8 vamos persistir no Supabase.</p>
                    </div>
                </div>
                <div class="rr-action-form">
                    <input type="text" id="rrAcaoTexto" placeholder="Descreva a ação definida na reunião...">
                    <input type="text" id="rrAcaoResp" placeholder="Responsável (ex: RH, Manutenção)">
                    <input type="date" id="rrAcaoPrazo" value="${rrDateParaIso(new Date())}">
                    <button type="button" class="rr-btn rr-btn-primary" onclick="window.RR.adicionarAcaoDraft()">
                        <i class="fas fa-plus"></i> Adicionar
                    </button>
                </div>
                <div class="rr-table-wrap">
                    <table class="rr-table">
                        <thead>
                            <tr>
                                <th>Ação / Encaminhamento</th>
                                <th>Responsável</th>
                                <th>Prazo</th>
                                <th>Status</th>
                                <th style="text-align:right;">Excluir</th>
                            </tr>
                        </thead>
                        <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Nenhum encaminhamento registrado.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    },

    montarGraficos(charts) {
        if (typeof echarts === 'undefined') return;
        charts.forEach((c, idx) => {
            const el = document.getElementById(`rrChart_${idx}`);
            if (!el) return;
            const instance = echarts.init(el);
            instance.setOption(c.option);
            this.charts.push(instance);
        });
    },

    // ---------- Dados de rascunho (mock) para aprovação visual ----------
    obterDadosRascunho(slideId) {
        const eixoBase = {
            axisLabel: { color: '#94a3b8' },
            axisLine: { lineStyle: { color: '#334155' } }
        };
        const gradeBase = {
            splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
        };

        const mapa = {
            resumo: {
                setores: [
                    { slideId: 'ssma', nome: 'SSMA', icon: 'fas fa-hard-hat', accent: '#10b981', valor: '94%', label: 'Aderência ASO/NRs', meta: '95%', progresso: 94, status: 'warn', delta: '+2,0%', positivoEhBom: true },
                    { slideId: 'rh', nome: 'RH (Pessoas)', icon: 'fas fa-users', accent: '#a855f7', valor: '2,8%', label: 'Taxa de Absenteísmo', meta: '≤ 2,5%', progresso: 82, status: 'warn', delta: '+0,3%', positivoEhBom: false },
                    { slideId: 'operacional', nome: 'Operacional', icon: 'fas fa-tractor', accent: '#f59e0b', valor: '102%', label: 'Atingimento de Produção', meta: '100%', progresso: 100, status: 'ok', delta: '+4,1%', positivoEhBom: true },
                    { slideId: 'logistica_campo', nome: 'Logística & Campo', icon: 'fas fa-truck', accent: '#06b6d4', valor: '96%', label: 'Aderência à Escala', meta: '95%', progresso: 96, status: 'ok', delta: '+1,2%', positivoEhBom: true },
                    { slideId: 'manutencao', nome: 'Manutenção & DM', icon: 'fas fa-tools', accent: '#f97316', valor: '86,4%', label: 'Disponibilidade Mecânica', meta: '90,0%', progresso: 86, status: 'bad', delta: '-1,8%', positivoEhBom: true },
                    { slideId: 'frotas_almox', nome: 'Frotas & Almox.', icon: 'fas fa-boxes', accent: '#6366f1', valor: '3', label: 'AETs a vencer (15d)', meta: '0', progresso: 76, status: 'warn', delta: '-2', positivoEhBom: false },
                    { slideId: 'perdas_fechamento', nome: 'Perdas & Custos', icon: 'fas fa-hand-holding-usd', accent: '#ef4444', valor: '1,4%', label: 'Índice de Perdas', meta: '≤ 1,5%', progresso: 92, status: 'ok', delta: '-0,2%', positivoEhBom: false }
                ],
                charts: [{
                    titulo: 'Atingimento por Área — Realizado × Meta (%) [Rascunho]',
                    subtitulo: 'Comparação rápida para guiar a prioridade de discussão na reunião',
                    icon: 'fas fa-bullseye',
                    color: '#3b82f6',
                    height: 250,
                    option: {
                        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                        legend: { data: ['Realizado (%)', 'Meta (%)'], textStyle: { color: '#94a3b8' }, top: 0 },
                        grid: { left: 40, right: 20, top: 38, bottom: 28 },
                        xAxis: { type: 'category', data: ['SSMA', 'RH', 'Operacional', 'Logística', 'Manutenção', 'Frotas/Almox', 'Perdas'], ...eixoBase },
                        yAxis: { type: 'value', max: 115, axisLabel: { color: '#94a3b8', formatter: '{value}%' }, ...gradeBase },
                        series: [
                            { name: 'Realizado (%)', type: 'bar', barWidth: 26, data: [94, 88, 102, 96, 86, 91, 98], itemStyle: { color: '#3b82f6', borderRadius: [5, 5, 0, 0] } },
                            { name: 'Meta (%)', type: 'line', data: [95, 92, 100, 95, 90, 95, 95], itemStyle: { color: '#10b981' }, lineStyle: { width: 2, type: 'dashed' }, symbolSize: 8 }
                        ]
                    }
                }]
            },

            ssma: {
                kpis: [
                    { label: 'Dias sem Afastamento', valor: '184', referencia: 'Recorde: 240 dias', status: 'ok', delta: '+30d', color: '#10b981' },
                    { label: 'Desvios / Incidentes', valor: '14', referencia: 'Meta: ≤ 12', status: 'warn', delta: '+2', positivoEhBom: false, color: '#f59e0b' },
                    { label: 'ASO / NRs em Dia', valor: '94%', referencia: 'Meta: 95%', progresso: 94, status: 'warn', delta: '+2,0%', color: '#10b981' },
                    { label: 'DDS & Inspeções', valor: '62', referencia: 'Realizadas no período', status: 'ok', delta: '+8', color: '#3b82f6' }
                ],
                charts: [
                    {
                        titulo: 'Desvios e Incidentes por Semana',
                        icon: 'fas fa-exclamation-triangle',
                        color: '#f59e0b',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 36, right: 16, top: 24, bottom: 26 },
                            xAxis: { type: 'category', data: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [
                                { name: 'Desvios', type: 'bar', data: [4, 3, 5, 2], itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] } },
                                { name: 'Incidentes', type: 'bar', data: [0, 1, 0, 0], itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } }
                            ]
                        }
                    },
                    {
                        titulo: 'Situação de ASO / NRs',
                        icon: 'fas fa-notes-medical',
                        color: '#10b981',
                        option: {
                            tooltip: { trigger: 'item' },
                            legend: { bottom: 0, textStyle: { color: '#94a3b8' } },
                            color: ['#10b981', '#f59e0b', '#ef4444'],
                            series: [{
                                type: 'pie', radius: ['46%', '72%'],
                                label: { show: false },
                                data: [
                                    { name: 'Regular', value: 188 },
                                    { name: 'Vencendo (30d)', value: 9 },
                                    { name: 'Vencido', value: 3 }
                                ]
                            }]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Pendências de SSMA (Rascunho)',
                    subtitulo: 'Será alimentada por ssma_saude_treinamentos, ssma_desvios_incidentes, ssma_dds e ssma_controle_epis',
                    headers: ['Categoria', 'Item / Frente', 'Quantidade', 'Prazo / Destaque', 'Status'],
                    rows: [
                        ['Treinamento', 'NR-35 / Direção Defensiva (Exemplo)', '3 colaboradores', 'Vencidos no mês', { badge: 'bad' }],
                        ['Saúde', 'ASO Periódico (Exemplo)', '9 colaboradores', 'Vencem em até 30 dias', { badge: 'warn' }],
                        ['EPI / Ambiente', 'Entregas de EPI e coleta de resíduos', '100% lançado', 'Em dia no período', { badge: 'ok' }]
                    ]
                }
            },

            rh: {
                kpis: [
                    { label: 'Efetivo Ativo', valor: '214', referencia: 'Quadro previsto: 220', progresso: 97, status: 'ok', delta: '+4', color: '#a855f7' },
                    { label: 'Absenteísmo', valor: '2,8%', referencia: 'Meta: ≤ 2,5%', progresso: 82, status: 'warn', delta: '+0,3%', positivoEhBom: false, color: '#f59e0b' },
                    { label: 'Atestados > 7d / INSS', valor: '5 / 2', referencia: 'Aguardando liberação RH', status: 'bad', delta: '+1', positivoEhBom: false, color: '#ef4444' },
                    { label: 'Saldo Banco de Horas', valor: '+148h', referencia: 'Acúmulo no período', status: 'ok', delta: '-12h', positivoEhBom: false, color: '#3b82f6' }
                ],
                charts: [
                    {
                        titulo: 'Dias Perdidos por Tipo de Ausência',
                        icon: 'fas fa-user-clock',
                        color: '#a855f7',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 36, right: 16, top: 24, bottom: 26 },
                            xAxis: { type: 'category', data: ['Atestados', 'Licenças', 'Faltas', 'Banco Horas'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [{ type: 'bar', barWidth: 34, data: [42, 12, 9, 5], itemStyle: { color: '#a855f7', borderRadius: [5, 5, 0, 0] } }]
                        }
                    },
                    {
                        titulo: 'Admissões × Desligamentos',
                        icon: 'fas fa-user-plus',
                        color: '#10b981',
                        option: {
                            tooltip: { trigger: 'axis' },
                            legend: { data: ['Admissões', 'Desligamentos'], textStyle: { color: '#94a3b8' }, top: 0 },
                            grid: { left: 36, right: 16, top: 34, bottom: 26 },
                            xAxis: { type: 'category', data: ['M-3', 'M-2', 'M-1', 'Atual'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [
                                { name: 'Admissões', type: 'bar', data: [6, 5, 8, 7], itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] } },
                                { name: 'Desligamentos', type: 'bar', data: [3, 4, 2, 3], itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } }
                            ]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Pontos de Atenção RH (Rascunho)',
                    subtitulo: 'Será alimentada por rh_colaboradores, rh_absenteismo, rh_banco_horas, rh_ferias e rh_advertencias',
                    headers: ['Frente', 'Indicador', 'Volume', 'Observação', 'Status'],
                    rows: [
                        ['INSS', 'Atestados ≥ 15 dias', '2 casos', 'Acompanhamento previdenciário', { badge: 'bad' }],
                        ['Retorno RH', 'Atestados 8 a 14 dias', '5 casos', 'Aguardando parecer', { badge: 'warn' }],
                        ['Férias', 'Vencimentos próximos (60d)', '4 colaboradores', 'Programação dentro do prazo', { badge: 'ok' }]
                    ]
                }
            },

            operacional: {
                kpis: [
                    { label: 'Produção Realizada', valor: '102%', referencia: 'Meta do período: 100%', progresso: 100, status: 'ok', delta: '+4,1%', color: '#f59e0b' },
                    { label: 'Faturamento Estimado', valor: 'R$ 1,42M', referencia: 'Meta: R$ 1,38M', status: 'ok', delta: '+2,9%', color: '#10b981' },
                    { label: 'SLA Geral', valor: '97,1%', referencia: 'Meta: 95,0%', progresso: 97, status: 'ok', delta: '+0,8%', color: '#3b82f6' },
                    { label: 'QDP - DIF', valor: '0,6%', referencia: 'Meta: ≤ 1,0%', status: 'ok', delta: '-0,3%', positivoEhBom: false, color: '#06b6d4' }
                ],
                charts: [
                    {
                        titulo: 'Produção Realizada × Meta por Semana',
                        icon: 'fas fa-chart-line',
                        color: '#f59e0b',
                        option: {
                            tooltip: { trigger: 'axis' },
                            legend: { data: ['Realizado', 'Meta'], textStyle: { color: '#94a3b8' }, top: 0 },
                            grid: { left: 42, right: 16, top: 34, bottom: 26 },
                            xAxis: { type: 'category', data: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [
                                { name: 'Realizado', type: 'bar', barWidth: 30, data: [312, 298, 336, 324], itemStyle: { color: '#f59e0b', borderRadius: [5, 5, 0, 0] } },
                                { name: 'Meta', type: 'line', data: [310, 310, 310, 310], itemStyle: { color: '#60a5fa' }, lineStyle: { type: 'dashed', width: 2 } }
                            ]
                        }
                    },
                    {
                        titulo: 'Desempenho por Fazenda / UP (Exemplo)',
                        icon: 'fas fa-seedling',
                        color: '#10b981',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 72, right: 20, top: 20, bottom: 26 },
                            xAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            yAxis: { type: 'category', data: ['UP-04', 'UP-03', 'UP-02', 'UP-01'], ...eixoBase },
                            series: [{ type: 'bar', barWidth: 20, data: [88, 97, 104, 112], itemStyle: { color: '#10b981', borderRadius: [0, 5, 5, 0] } }]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Entregáveis e Jornadas (Rascunho)',
                    subtitulo: 'Será alimentada por producao_frota, desempenho_frota, evolucao_fazendas, sla e qdp_dif',
                    headers: ['Frente', 'Indicador', 'Meta', 'Realizado', 'Status'],
                    rows: [
                        ['Transporte', 'Volume transportado', '1.240', '1.270', { badge: 'ok' }],
                        ['Gruas', 'Produtividade média', '100%', '96%', { badge: 'warn' }],
                        ['Jornadas', 'Aderência de jornada', '95%', '97,5%', { badge: 'ok' }]
                    ]
                }
            },

            logistica_campo: {
                kpis: [
                    { label: 'Aderência à Escala', valor: '96%', referencia: 'Meta: 95%', progresso: 96, status: 'ok', delta: '+1,2%', color: '#06b6d4' },
                    { label: 'Conjuntos Disponíveis', valor: '28', referencia: 'Total frota: 32', progresso: 88, status: 'ok', delta: '+2', color: '#3b82f6' },
                    { label: 'Abastecimentos Comboio', valor: '412', referencia: 'Gruas + Frota Leve', status: 'ok', delta: '+18', color: '#10b981' },
                    { label: 'Baterias em Carga / Campo', valor: '11 / 19', referencia: 'Ciclo 72h', status: 'ok', delta: '0', color: '#f59e0b' }
                ],
                charts: [
                    {
                        titulo: 'Status de Alocação dos Turnos (Exemplo)',
                        icon: 'fas fa-calendar-check',
                        color: '#06b6d4',
                        option: {
                            tooltip: { trigger: 'axis' },
                            legend: { data: ['Dia', 'Noite'], textStyle: { color: '#94a3b8' }, top: 0 },
                            grid: { left: 36, right: 16, top: 34, bottom: 26 },
                            xAxis: { type: 'category', data: ['Escalados', 'Ativos', 'Reservas', 'Extras'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [
                                { name: 'Dia', type: 'bar', data: [42, 40, 4, 3], itemStyle: { color: '#06b6d4', borderRadius: [4, 4, 0, 0] } },
                                { name: 'Noite', type: 'bar', data: [38, 36, 3, 2], itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] } }
                            ]
                        }
                    },
                    {
                        titulo: 'Volume de Abastecimento (Comboio × Gruas)',
                        icon: 'fas fa-gas-pump',
                        color: '#10b981',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 42, right: 16, top: 24, bottom: 26 },
                            xAxis: { type: 'category', data: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [{ name: 'Litros (mil)', type: 'line', smooth: true, areaStyle: { opacity: 0.18 }, data: [18.4, 21.1, 19.8, 22.0], itemStyle: { color: '#10b981' }, lineStyle: { width: 3 } }]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Resumo Logística & Campo (Rascunho)',
                    subtitulo: 'Será alimentada por escala, troca_turno, comboio_abastecimento e campo_controle_baterias',
                    headers: ['Bloco', 'Indicador', 'Valor', 'Observação', 'Status'],
                    rows: [
                        ['Escala', 'Motoristas sem conjunto', '3', 'Prontos para realocação', { badge: 'ok' }],
                        ['Campo', 'Baterias com ciclo próximo de 72h', '2', 'Programar troca no turno', { badge: 'warn' }],
                        ['Comboio', 'Registros sincronizados', '412', 'Sem pendências críticas', { badge: 'ok' }]
                    ]
                }
            },

            manutencao: {
                kpis: [
                    { label: 'DM Geral da Frota', valor: '86,4%', referencia: 'Meta: 90,0%', progresso: 86, status: 'bad', delta: '-1,8%', color: '#ef4444' },
                    { label: 'O.S. Abertas / Atrasadas', valor: '18 / 4', referencia: 'Encerradas: 96', status: 'warn', delta: '+3', positivoEhBom: false, color: '#f59e0b' },
                    { label: 'Preventiva × Corretiva', valor: '62% / 38%', referencia: 'Meta Prev.: ≥ 70%', progresso: 62, status: 'warn', delta: '+4%', color: '#3b82f6' },
                    { label: 'Atendimentos Borracharia', valor: '47', referencia: 'No período selecionado', status: 'ok', delta: '-5', positivoEhBom: false, color: '#10b981' }
                ],
                charts: [
                    {
                        titulo: 'Evolução de Disponibilidade Mecânica (DM %)',
                        icon: 'fas fa-chart-line',
                        color: '#f97316',
                        option: {
                            tooltip: { trigger: 'axis' },
                            legend: { data: ['DM Real (%)', 'Meta (%)'], textStyle: { color: '#94a3b8' }, top: 0 },
                            grid: { left: 40, right: 16, top: 34, bottom: 26 },
                            xAxis: { type: 'category', data: ['S-3', 'S-2', 'S-1', 'Atual'], ...eixoBase },
                            yAxis: { type: 'value', min: 70, max: 100, axisLabel: { color: '#94a3b8', formatter: '{value}%' }, ...gradeBase },
                            series: [
                                { name: 'DM Real (%)', type: 'line', smooth: true, data: [89.1, 88.2, 87.5, 86.4], itemStyle: { color: '#f97316' }, lineStyle: { width: 3 } },
                                { name: 'Meta (%)', type: 'line', data: [90, 90, 90, 90], itemStyle: { color: '#10b981' }, lineStyle: { type: 'dashed', width: 2 } }
                            ]
                        }
                    },
                    {
                        titulo: 'Top Ofensores — Horas Paradas (Exemplo)',
                        icon: 'fas fa-tools',
                        color: '#ef4444',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 84, right: 20, top: 20, bottom: 26 },
                            xAxis: { type: 'value', axisLabel: { color: '#94a3b8', formatter: '{value}h' }, ...gradeBase },
                            yAxis: { type: 'category', data: ['Frota 05', 'Frota 04', 'Frota 03', 'Frota 02', 'Frota 01'], ...eixoBase },
                            series: [{ type: 'bar', barWidth: 18, data: [14, 19, 24, 31, 42], itemStyle: { color: '#ef4444', borderRadius: [0, 5, 5, 0] } }]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Top O.S. Críticas (Rascunho)',
                    subtitulo: 'Será alimentada por os, historico_os, controle_manutencao, borracharia e relatorio_gerencial (DM)',
                    headers: ['Frota / Placa', 'Tipo', 'Sistema', 'Tempo Parado', 'Status'],
                    rows: [
                        ['Exemplo FROTA-01', 'Corretiva', 'Motor / Injeção', '42h', { badge: 'bad' }],
                        ['Exemplo FROTA-02', 'Corretiva', 'Sistema Hidráulico', '31h', { badge: 'bad' }],
                        ['Exemplo FROTA-03', 'Preventiva', 'Revisão 10.000 km', '12h', { badge: 'ok' }]
                    ]
                }
            },

            frotas_almox: {
                kpis: [
                    { label: 'Licenças / AETs Vencidas', valor: '0', referencia: '3 vencem em 15 dias', status: 'warn', delta: '0', positivoEhBom: false, color: '#6366f1' },
                    { label: 'Engates / Desengates', valor: '29', referencia: 'Movimentações no período', status: 'ok', delta: '+6', color: '#3b82f6' },
                    { label: 'Multas no Período', valor: '2', referencia: 'Meta: 0', status: 'warn', delta: '-1', positivoEhBom: false, color: '#f59e0b' },
                    { label: 'Itens no Estoque Mínimo', valor: '11', referencia: 'Almoxarifado', status: 'bad', delta: '+3', positivoEhBom: false, color: '#ef4444' }
                ],
                charts: [
                    {
                        titulo: 'Requisições e Entregas no Almoxarifado',
                        icon: 'fas fa-boxes',
                        color: '#6366f1',
                        option: {
                            tooltip: { trigger: 'axis' },
                            grid: { left: 36, right: 16, top: 24, bottom: 26 },
                            xAxis: { type: 'category', data: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'], ...eixoBase },
                            yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                            series: [{ type: 'bar', barWidth: 30, data: [58, 64, 71, 60], itemStyle: { color: '#6366f1', borderRadius: [5, 5, 0, 0] } }]
                        }
                    },
                    {
                        titulo: 'Saúde Documental da Frota (AETs)',
                        icon: 'fas fa-id-card',
                        color: '#10b981',
                        option: {
                            tooltip: { trigger: 'item' },
                            legend: { bottom: 0, textStyle: { color: '#94a3b8' } },
                            color: ['#10b981', '#f59e0b', '#ef4444'],
                            series: [{
                                type: 'pie', radius: ['46%', '72%'],
                                label: { show: false },
                                data: [
                                    { name: 'Regulares', value: 64 },
                                    { name: 'A vencer (15d)', value: 3 },
                                    { name: 'Vencidas', value: 0 }
                                ]
                            }]
                        }
                    }
                ],
                table: {
                    titulo: 'Estrutura prevista — Alertas de Frotas & Almoxarifado (Rascunho)',
                    subtitulo: 'Será alimentada por frota_licencas, frota_engate_desengate, frota_controle_multas e almoxarifado',
                    headers: ['Área', 'Descrição', 'Quantidade', 'Ação Sugerida', 'Status'],
                    rows: [
                        ['Almoxarifado', 'Itens atingiram estoque mínimo', '11 itens', 'Emitir solicitação de compra', { badge: 'bad' }],
                        ['Frotas', 'AETs com vencimento em 15 dias', '3 licenças', 'Renovar protocolo', { badge: 'warn' }],
                        ['Frotas', 'Compatibilidade Engates/CRLV', '100% regular', 'Manter monitoramento', { badge: 'ok' }]
                    ]
                }
            },

            perdas_fechamento: {
                kpis: [
                    { id: 'perdas', label: 'Perdas Consolidadas', valor: '1,4%', referencia: 'Meta: ≤ 1,5%', progresso: 92, status: 'ok', delta: '-0,2%', positivoEhBom: false, color: '#10b981' },
                    { id: 'ocorrencias', label: 'Ocorrências / Avarias', valor: '6', referencia: 'Controladoria', status: 'warn', delta: '+1', positivoEhBom: false, color: '#f59e0b' },
                    { id: 'centros', label: 'Centros Acima Orçado', valor: '2', referencia: 'De 9 centros de custo', status: 'warn', delta: '0', positivoEhBom: false, color: '#3b82f6' },
                    { id: 'acoes_abertas', label: 'Ações em Aberto', valor: '2', referencia: 'Plano de ação desta reunião', status: 'warn', delta: '', color: '#ef4444' }
                ],
                charts: [{
                    titulo: 'Composição de Perdas por Causa (Exemplo)',
                    subtitulo: 'Será ligada a gerencial_perdas, controle_perdas e relatorio_ocorrencias',
                    icon: 'fas fa-hand-holding-usd',
                    color: '#ef4444',
                    height: 230,
                    option: {
                        tooltip: { trigger: 'axis' },
                        grid: { left: 42, right: 20, top: 24, bottom: 26 },
                        xAxis: { type: 'category', data: ['Manutenção', 'Clima', 'Falta Operador', 'Fila Fábrica', 'Avarias'], ...eixoBase },
                        yAxis: { type: 'value', axisLabel: { color: '#94a3b8' }, ...gradeBase },
                        series: [{ type: 'bar', barWidth: 36, data: [38, 22, 16, 14, 10], itemStyle: { color: '#ef4444', borderRadius: [5, 5, 0, 0] } }]
                    }
                }]
            }
        };

        return mapa[slideId] || { kpis: [], charts: [] };
    }
};

// =================================================================
// LISTENERS GLOBAIS (REGISTRADOS APENAS 1 VEZ)
// =================================================================
function registrarListenersGlobaisRR() {
    if (window.__rrGlobalListenersBound) return;
    window.__rrGlobalListenersBound = true;

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (!window.RR.verificarLimpeza()) return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => window.RR.resizeCharts(), 120);
    });

    document.addEventListener('fullscreenchange', () => {
        if (!window.RR.estaAtivoNoDom()) return;
        if (!document.fullscreenElement && window.RR.modoApresentacao) {
            window.RR.modoApresentacao = false;
            document.body.classList.remove('rr-present-mode');
            window.RR.renderizarNavegacao();
        }
        setTimeout(() => window.RR.resizeCharts(), 180);
    });

    document.addEventListener('keydown', (e) => {
        if (!window.RR.verificarLimpeza()) return;

        // Ignora atalhos quando usuário está digitando ou na busca Ctrl+K
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
        const qsModal = document.getElementById('sgcQuickSearchModal');
        if (qsModal && qsModal.classList.contains('show')) return;

        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
            e.preventDefault();
            window.RR.irParaProximo();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
            e.preventDefault();
            window.RR.irParaAnterior();
        } else if (e.key === ' ' && window.RR.modoApresentacao) {
            e.preventDefault();
            window.RR.irParaProximo();
        } else if (e.key === 'Home') {
            e.preventDefault();
            window.RR.irParaSlide(0);
        } else if (e.key === 'End') {
            e.preventDefault();
            window.RR.irParaSlide(window.RR_SLIDES_DEF.length - 1);
        } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            window.RR.alternarModoApresentacao();
        } else if (e.key === 'Escape') {
            const drawer = document.getElementById('rrNotesDrawer');
            if (drawer && drawer.classList.contains('open')) {
                window.RR.fecharNotas();
            } else if (window.RR.modoApresentacao) {
                window.RR.sairModoApresentacao();
            }
        } else if (/^[1-8]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const targetIdx = parseInt(e.key, 10) - 1;
            if (targetIdx < window.RR_SLIDES_DEF.length) {
                e.preventDefault();
                window.RR.irParaSlide(targetIdx);
            }
        }
    });
}

// =================================================================
// INICIALIZADOR CHAMADO PELO menu.js
// =================================================================
window.initGerencialReuniaoResultados = async function() {
    registrarListenersGlobaisRR();

    if (!window.RR.dataInicio || !window.RR.dataFim) {
        window.RR.aplicarAtalhoPeriodo('MES_ATUAL', false);
    } else {
        ['ULTIMOS_7', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30', 'ANO_ATUAL'].forEach(k => {
            const el = document.getElementById('rrPill_' + k);
            if (el) el.classList.toggle('active', k === window.RR.atalhoPeriodo);
        });
        const elIni = document.getElementById('rrDataInicio');
        const elFim = document.getElementById('rrDataFim');
        if (elIni) elIni.value = window.RR.dataInicio;
        if (elFim) elFim.value = window.RR.dataFim;
    }

    await window.RR.carregarFiliais();
    window.RR.atualizarHudContexto();
    window.RR.renderizarNavegacao();
    window.RR.atualizarConteudoNotas();
    await window.RR.renderizarSlideAtual();
};