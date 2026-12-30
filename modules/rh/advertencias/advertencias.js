// ==================== modules/rh/advertencias/advertencias.js ====================

import {
    advState,
    escapeHtml,
    carregarDadosIniciaisDB
} from './advertencias_core.js?v=4.0.0';

import {
    preencherSelectColaboradores,
    preencherSelectDesviosModal,
    filtrarOpcoesDesvioModalRH,
    atualizarKPIsAdvertencias,
    renderizarTabelaAdvertenciasRH,
    abrirUploadPdfAdvertenciaRH,
    processarUploadRapidoCartaRH,
    visualizarPdfAdvertenciaRH,
    fecharModalVisualizarAnexoAdvRH,
    calcularSugestaoMatrizAdvertenciaRH,
    aoMudarNivelAplicacaoModalRH,
    calcularRetornoSuspensaoRH,
    abrirModalAdvertenciaRH,
    fecharModalAdvertenciaRH,
    salvarAdvertenciaRH,
    excluirAdvertenciaRH
} from './advertencias_registros.js?v=4.0.0';

import {
    renderizarTabelaMatrizRH,
    aoMudarNaturezaItemMatrizRH,
    abrirModalItemMatrizRH,
    fecharModalItemMatrizRH,
    salvarItemMatrizRH,
    excluirItemMatrizRH
} from './advertencias_matriz.js?v=4.0.0';

import {
    imprimirTermoAdvertenciaRH,
    exportarAdvertenciasRHExcel
} from './advertencias_carta.js?v=4.0.0';

import {
    obterNiveisAdv,
    carregarAlcadaAdv,
    atualizarResumoFluxoModalAdv,
    abrirFichaAdvertenciaRH,
    fecharFichaAdvertenciaRH,
    editarAdvDaFichaRH,
    imprimirAdvDaFichaRH,
    assinarAdvComoSolicitante,
    assinarAdvComoSupervisor,
    assinarAdvComoCoordenador,
    aprovarAdvGerente,
    assinarAdvComoGerente,
    reprovarAdvWorkflow
} from './advertencias_workflow.js?v=4.0.0';

function mudarAbaAdvertenciasRH(aba) {
    const divReg = document.getElementById('abaAdvRegistrosRH');
    const divMat = document.getElementById('abaAdvMatrizRH');
    const btnReg = document.getElementById('tabBtnAdvRegistrosRH');
    const btnMat = document.getElementById('tabBtnAdvMatrizRH');

    if (aba === 'registros') {
        divReg?.classList.remove('hidden');
        divMat?.classList.add('hidden');
        if (btnReg) btnReg.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-amber-600 text-white transition flex items-center gap-2';
        if (btnMat) btnMat.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
    } else {
        divReg?.classList.add('hidden');
        divMat?.classList.remove('hidden');
        if (btnMat) btnMat.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white transition flex items-center gap-2';
        if (btnReg) btnReg.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
        renderizarTabelaMatrizRH();
    }
}

async function carregarAdvertenciasRH() {
    const tbody = document.getElementById('rhAdvTbody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando medidas disciplinares e matriz...</td></tr>';
    }

    try {
        const { colaboradores, matriz, advertencias } = await carregarDadosIniciaisDB();
        advState.colaboradores = colaboradores;
        advState.matriz = matriz;
        advState.advertencias = advertencias;

        preencherSelectColaboradores();
        preencherSelectDesviosModal('');
        atualizarKPIsAdvertencias();
        renderizarTabelaAdvertenciasRH();
        renderizarTabelaMatrizRH();
    } catch (err) {
        console.error('[RH Advertências] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="9" class="p-6 text-center text-red-400">Erro ao carregar dados: ${escapeHtml(err.message)}</td></tr>`;
        }
    }
}

async function initRHAdvertencias() {
    await carregarAdvertenciasRH();
}

// Expõe estado e handlers globalmente para compatibilidade com o HTML, roteador e Central de Pendências
Object.assign(window, {
    __rhAdvState: advState,
    initRHAdvertencias,
    mudarAbaAdvertenciasRH,
    carregarAdvertenciasRH,
    filtrarOpcoesDesvioModalRH,
    renderizarTabelaAdvertenciasRH,
    abrirUploadPdfAdvertenciaRH,
    processarUploadRapidoCartaRH,
    visualizarPdfAdvertenciaRH,
    fecharModalVisualizarAnexoAdvRH,
    calcularSugestaoMatrizAdvertenciaRH,
    aoMudarNivelAplicacaoModalRH,
    calcularRetornoSuspensaoRH,
    abrirModalAdvertenciaRH,
    fecharModalAdvertenciaRH,
    salvarAdvertenciaRH,
    excluirAdvertenciaRH,
    renderizarTabelaMatrizRH,
    aoMudarNaturezaItemMatrizRH,
    abrirModalItemMatrizRH,
    fecharModalItemMatrizRH,
    salvarItemMatrizRH,
    excluirItemMatrizRH,
    imprimirTermoAdvertenciaRH,
    exportarAdvertenciasRHExcel,
    obterNiveisAdv,
    carregarAlcadaAdv,
    atualizarResumoFluxoModalAdv,
    abrirFichaAdvertenciaRH,
    fecharFichaAdvertenciaRH,
    editarAdvDaFichaRH,
    imprimirAdvDaFichaRH,
    assinarAdvComoSolicitante,
    assinarAdvComoSupervisor,
    assinarAdvComoCoordenador,
    aprovarAdvGerente,
    assinarAdvComoGerente,
    reprovarAdvWorkflow
});