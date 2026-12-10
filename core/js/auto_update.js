// ==================== core/js/auto_update.js ====================
(function () {
    let versaoLocalAtual = null;
    let atualizacaoPendente = false;
    let recarregando = false;
    let ultimaInteracao = Date.now();
    let ultimaDigitacaoFormulario = 0;

    const INTERVALO_VERIFICACAO_MS = 180000; // Verifica version.json a cada 3 minutos
    const TEMPO_OCIOSIDADE_MS = 45000;       // 45 segundos sem interação para recarregar em silêncio
    const PROTECAO_DIGITACAO_MS = 180000;    // 3 minutos de proteção após digitar em formulário

    function registrarInteracao(evento) {
        ultimaInteracao = Date.now();

        if (evento && (evento.type === 'input' || evento.type === 'change')) {
            const alvo = evento.target;
            if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT')) {
                const tipo = (alvo.type || '').toLowerCase();
                const idLower = (alvo.id || '').toLowerCase();
                const ehBuscaOuFiltro = tipo === 'search'
                    || idLower.includes('busca')
                    || idLower.includes('filtro')
                    || idLower.includes('search');

                if (!ehBuscaOuFiltro) {
                    ultimaDigitacaoFormulario = Date.now();
                }
            }
        }
    }

    function limparProtecaoDigitacao() {
        ultimaDigitacaoFormulario = 0;
        ultimaInteracao = Date.now();
    }

    // Monitora interações para evitar recarregar enquanto o colaborador estiver trabalhando
    ['keydown', 'mousedown', 'touchstart', 'input', 'change'].forEach((evt) => {
        document.addEventListener(evt, registrarInteracao, { passive: true, capture: true });
    });

    document.addEventListener('submit', limparProtecaoDigitacao, { passive: true, capture: true });

    function elementoVisivel(el) {
        if (!el) return false;
        const estilo = window.getComputedStyle(el);
        return estilo.display !== 'none'
            && estilo.visibility !== 'hidden'
            && parseFloat(estilo.opacity || '1') > 0;
    }

    function estaNoPainelTVOuTelaCheia() {
        // Bloqueia reload se estiver em tela cheia (botão Tela Cheia)
        if (document.fullscreenElement) return true;

        // Bloqueia reload se o Painel TV estiver aberto na tela
        const painelTV = document.getElementById('painelTvFundo');
        if (painelTV && elementoVisivel(painelTV)) return true;

        return false;
    }

    function usuarioEstaEmModalOuDigitando() {
        // 1. Verifica se algum campo está com foco ativo
        const ativo = document.activeElement;
        if (ativo && (
            ativo.tagName === 'INPUT' ||
            ativo.tagName === 'TEXTAREA' ||
            ativo.tagName === 'SELECT' ||
            ativo.isContentEditable
        )) {
            return true;
        }

        // 2. Verifica se existe algum modal aberto (classes do SGC, Tailwind e SweetAlert2)
        const seletoresModais = [
            '.almo-modal',
            '.modal-overlay',
            '.swal2-container',
            'div[id^="modal"]'
        ];

        for (const seletor of seletoresModais) {
            const elementos = document.querySelectorAll(seletor);
            for (const el of elementos) {
                if (el.classList.contains('hidden')) continue;
                const estilo = window.getComputedStyle(el);
                const ehOverlayFixo = estilo.position === 'fixed';
                if (ehOverlayFixo && elementoVisivel(el)) {
                    return true;
                }
            }
        }

        return false;
    }

    function digitouRecentemente() {
        if (!ultimaDigitacaoFormulario) return false;
        return (Date.now() - ultimaDigitacaoFormulario) < PROTECAO_DIGITACAO_MS;
    }

    async function recarregarSilenciosamente() {
        if (recarregando || estaNoPainelTVOuTelaCheia()) return;
        recarregando = true;

        try {
            if ('caches' in window) {
                const nomes = await caches.keys();
                await Promise.all(nomes.map((nome) => caches.delete(nome)));
            }
        } catch (e) {
            // Ignora erro caso a Cache API não esteja disponível
        }

        window.location.reload();
    }

    function tentarAplicarAtualizacaoSilenciosa() {
        if (!atualizacaoPendente || recarregando) return;
        if (estaNoPainelTVOuTelaCheia()) return;

        const bloqueado = usuarioEstaEmModalOuDigitando();
        if (bloqueado || digitouRecentemente()) return;

        const tempoOcioso = Date.now() - ultimaInteracao;

        // Recarrega silenciosamente quando o usuário fica ocioso fora de modais/formulários
        if (tempoOcioso >= TEMPO_OCIOSIDADE_MS) {
            recarregarSilenciosamente();
        }
    }

    async function verificarAtualizacaoSGC() {
        if (atualizacaoPendente) {
            tentarAplicarAtualizacaoSilenciosa();
            return;
        }

        try {
            const resp = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
            if (!resp.ok) return;
            const dados = await resp.json();
            if (!dados || !dados.versao) return;

            if (!versaoLocalAtual) {
                versaoLocalAtual = dados.versao;
                return;
            }

            if (dados.versao !== versaoLocalAtual) {
                atualizacaoPendente = true;
                tentarAplicarAtualizacaoSilenciosa();
            }
        } catch (e) {
            // Silencioso para não poluir console se estiver offline
        }
    }

    // Se o colaborador trocou de aba e voltou sem nenhum modal/formulário ativo, atualiza na hora sem aviso
    document.addEventListener('visibilitychange', () => {
        if (atualizacaoPendente && document.visibilityState === 'visible') {
            if (!estaNoPainelTVOuTelaCheia() && !usuarioEstaEmModalOuDigitando() && !digitouRecentemente()) {
                recarregarSilenciosamente();
            }
        }
    });

    // Verifica 5 segundos após abrir e depois a cada 3 minutos
    setTimeout(verificarAtualizacaoSGC, 5000);
    setInterval(verificarAtualizacaoSGC, INTERVALO_VERIFICACAO_MS);

    // A cada 15 segundos verifica se chegou um momento seguro para aplicar atualização pendente
    setInterval(tentarAplicarAtualizacaoSilenciosa, 15000);
})();