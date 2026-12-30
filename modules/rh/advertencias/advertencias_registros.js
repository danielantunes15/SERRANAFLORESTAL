// ==================== modules/rh/advertencias/advertencias_registros.js ====================

import {
    advState,
    getFilialAtual,
    getUsuarioLogadoNome,
    getDataHojeISO,
    formatarDataBR,
    escapeHtml,
    getBadgeNatureza,
    getBadgeNivelAplicacao,
    getBadgeStatusAprovacao,
    getAdvertenciasFiltradas,
    salvarAdvertenciaDB,
    excluirAdvertenciaDB,
    uploadPdfAssinadoDB,
    obterUrlPdfAssinadoDB
} from './advertencias_core.js?v=4.0.0';

import { imprimirTermoAdvertenciaRH } from './advertencias_carta.js?v=4.0.0';
import {
    obterNiveisAdv,
    carregarAlcadaAdv,
    renderizarSeloAssinaturasTabelaAdv,
    assinarAdvComoSolicitante
} from './advertencias_workflow.js?v=4.0.0';

// -------------------- COMPACTAÇÃO DE ARQUIVO --------------------
function formatarTamanhoArquivo(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function compactarImagemParaUpload(file, maxDim = 1600, qualidade = 0.72) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onerror = () => resolve(file);
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = () => resolve(file);
            img.onload = () => {
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                canvas.toBlob((blob) => {
                    if (!blob || blob.size >= file.size) {
                        resolve(file);
                        return;
                    }
                    const nomeBase = file.name.replace(/\.[^.]+$/, '');
                    const arquivoCompactado = new File([blob], `${nomeBase}.jpg`, {
                        type: 'image/jpeg',
                        lastModified: Date.now()
                    });
                    resolve(arquivoCompactado);
                }, 'image/jpeg', qualidade);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

// -------------------- SELECTS DO MODAL --------------------
export function preencherSelectColaboradores() {
    const sel = document.getElementById('rhAdvColaborador');
    if (!sel) return;
    const atual = sel.value;
    sel.innerHTML = '<option value="">Selecione o colaborador...</option>' +
        advState.colaboradores.map(c => {
            const mat = c.cod_funcionario ? `[${String(c.cod_funcionario).padStart(4, '0')}] ` : '';
            return `<option value="${c.id}">${mat}${escapeHtml(c.nome)} (${escapeHtml(c.funcao || '-')})</option>`;
        }).join('');
    sel.value = atual;
}

export function preencherSelectDesviosModal(filtroTexto = '', valorManter = '') {
    const sel = document.getElementById('rhAdvMatrizId');
    if (!sel) return;
    const termo = String(filtroTexto || '').trim().toLowerCase();
    const lista = advState.matriz.filter(m => {
        if (!termo) return true;
        return String(m.codigo || '').toLowerCase().includes(termo) ||
               String(m.descricao || '').toLowerCase().includes(termo) ||
               String(m.natureza || '').toLowerCase().includes(termo);
    });

    sel.innerHTML = '<option value="">Selecione o desvio (DVS) da Matriz...</option>' +
        lista.map(m => {
            const nat = m.subnivel ? `${m.natureza} ${m.subnivel}` : m.natureza;
            const descCurta = m.descricao.length > 95 ? m.descricao.slice(0, 92) + '...' : m.descricao;
            return `<option value="${m.id}">[${m.codigo}] (${nat}) — ${escapeHtml(descCurta)}</option>`;
        }).join('');

    if (valorManter) sel.value = String(valorManter);
}

export function filtrarOpcoesDesvioModalRH() {
    const termo = document.getElementById('rhAdvFiltroDesvioSelect')?.value || '';
    const atual = document.getElementById('rhAdvMatrizId')?.value || '';
    preencherSelectDesviosModal(termo, atual);
}

// -------------------- KPIS & TABELA --------------------
export function atualizarKPIsAdvertencias() {
    const lista = advState.advertencias || [];
    let orientacao = 0, advertencia = 0, suspensao = 0, rescisao = 0, pendentes = 0;

    lista.forEach(a => {
        const n = String(a.nivel_aplicacao || '');
        if (n.includes('Orientação')) orientacao++;
        else if (n.includes('Advertência')) advertencia++;
        else if (n.includes('Suspensão')) suspensao++;
        else if (n.includes('Rescisão')) rescisao++;
        const stAprov = a.status_aprovacao || 'Aprovada';
        const pendFluxo = ['Rascunho', 'Reprovada', 'Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura'].includes(stAprov);
        if (pendFluxo || a.status_assinatura === 'Pendente Assinatura') pendentes++;
    });

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('rhAdvKpiTotal', lista.length);
    setTxt('rhAdvKpiOrientacao', orientacao);
    setTxt('rhAdvKpiAdvertencia', advertencia);
    setTxt('rhAdvKpiSuspensao', suspensao);
    setTxt('rhAdvKpiRescisao', rescisao);
    setTxt('rhAdvKpiPendentes', pendentes);
}

export function renderizarTabelaAdvertenciasRH() {
    const tbody = document.getElementById('rhAdvTbody');
    if (!tbody) return;

    const filtradas = getAdvertenciasFiltradas();
    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-8 text-center text-slate-400">Nenhum registro encontrado. Clique em "Nova Abordagem / Medida" para lançar.</td></tr>';
        return;
    }

    const niveis = obterNiveisAdv();

    tbody.innerHTML = filtradas.map(a => {
        const stAprov = a.status_aprovacao || 'Aprovada';
        const seloAssinaturas = renderizarSeloAssinaturasTabelaAdv(a);
        const bloqueadaEdicao = !niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada'].includes(stAprov);
        const podeEditarLinha = niveis.editar && !bloqueadaEdicao;
        const podeExcluirLinha = niveis.excluir && (niveis.isSuper || (stAprov !== 'Aprovada' && a.status_assinatura !== 'Assinado'));

        const badgeAss = a.status_assinatura === 'Assinado'
            ? '<span class="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold text-[10px]">Assinado</span>'
            : (a.status_assinatura === 'Recusou Assinar'
                ? '<span class="inline-flex items-center px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/35 font-bold text-[10px]">Recusou (Test.)</span>'
                : '<span class="inline-flex items-center px-2 py-0.5 rounded bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/35 font-bold text-[10px]">Pendente</span>');

        const temAnexo = Boolean(a.arquivo_assinado_url || a.arquivo_assinado_path);
        const blocoPdf = temAnexo
            ? `<div class="mt-1.5 flex items-center justify-center gap-1">
                    <button onclick="visualizarPdfAdvertenciaRH(${a.id})" class="px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold transition inline-flex items-center gap-1" title="Abrir documento assinado na tela">
                        <i class="fas fa-file-alt"></i> Ver Anexo
                    </button>
                    <button onclick="abrirUploadPdfAdvertenciaRH(${a.id})" class="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[10px] transition" title="Substituir arquivo assinado">
                        <i class="fas fa-sync-alt"></i>
                    </button>
               </div>`
            : `<div class="mt-1.5">
                    <button onclick="abrirUploadPdfAdvertenciaRH(${a.id})" class="px-2.5 py-1 rounded bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 text-[10px] font-bold transition inline-flex items-center gap-1" title="Importar PDF ou foto assinada (com compactação automática)">
                        <i class="fas fa-upload"></i> Importar
                    </button>
               </div>`;

        const infoSusp = (a.nivel_aplicacao && a.nivel_aplicacao.includes('Suspensão') && a.dias_suspensao > 0)
            ? `<div class="text-[10px] text-orange-300/90 mt-1">${a.dias_suspensao} dia(s) • Retorno: ${formatarDataBR(a.data_retorno_suspensao)}</div>`
            : '';

        return `<tr class="hover:bg-slate-800/45 transition-colors">
            <td class="px-3.5 py-3 whitespace-nowrap align-middle">
                <div class="text-white font-bold">${formatarDataBR(a.data_ocorrencia)}</div>
                <div class="text-[10px] text-slate-400">Aplic: ${formatarDataBR(a.data_aplicacao)}</div>
            </td>
            <td class="px-3.5 py-3 align-middle">
                <div class="text-white font-bold leading-snug">${escapeHtml(a.colaborador_nome)}</div>
                <div class="text-[10px] text-slate-400 mt-0.5">${a.colaborador_matricula ? 'Mat: ' + escapeHtml(a.colaborador_matricula) + ' • ' : ''}${escapeHtml(a.colaborador_funcao || '-')}</div>
            </td>
            <td class="px-3.5 py-3 max-w-[280px] align-middle">
                <div class="text-amber-300 font-mono font-bold">${escapeHtml(a.codigo_desvio || '-')}</div>
                <div class="text-slate-300 truncate mt-0.5" title="${escapeHtml(a.descricao_desvio || '')}">${escapeHtml(a.descricao_desvio || '-')}</div>
                ${a.placa_equipamento ? `<div class="text-[10px] text-slate-400 mt-0.5">Equip/Placa: ${escapeHtml(a.placa_equipamento)}</div>` : ''}
            </td>
            <td class="px-3 py-3 text-center align-middle">${getBadgeNatureza(a.natureza_desvio, a.subnivel_desvio)}</td>
            <td class="px-2.5 py-3 text-center align-middle">
                <span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-800 border border-slate-700 text-white font-extrabold text-[10.5px]">${a.ocorrencia_numero || 1}ª</span>
            </td>
            <td class="px-3 py-3 align-middle">
                ${getBadgeNivelAplicacao(a.nivel_aplicacao)}
                ${infoSusp}
            </td>
            <td class="px-3 py-3 text-center align-middle">
                <div>${getBadgeStatusAprovacao(stAprov)}</div>
                ${seloAssinaturas}
            </td>
            <td class="px-3 py-3 text-center align-middle">
                <div>${badgeAss}</div>
                ${blocoPdf}
            </td>
            <td class="px-3.5 py-3 text-right whitespace-nowrap align-middle">
                <div class="inline-flex items-center justify-end gap-1">
                    ${(stAprov === 'Aguardando Supervisor' && niveis.assinarSupervisor) ? `
                        <button onclick="assinarAdvComoSupervisor(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-sky-600/20 hover:bg-sky-600/40 border border-sky-500/40 text-sky-300 rounded-md text-xs transition" title="Confirmar e Assinar (Supervisor)">
                            <i class="fas fa-signature"></i>
                        </button>` : ''}
                    ${(stAprov === 'Aguardando Coordenador' && niveis.assinarCoordenador) ? `
                        <button onclick="assinarAdvComoCoordenador(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-300 rounded-md text-xs transition" title="Confirmar e Assinar (Coordenador)">
                            <i class="fas fa-signature"></i>
                        </button>` : ''}
                    ${(stAprov === 'Aguardando Aprovação' && niveis.aprovar) ? `
                        <button onclick="aprovarAdvGerente(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-teal-600/20 hover:bg-teal-600/40 border border-teal-500/40 text-teal-300 rounded-md text-xs transition" title="Aprovar Medida (Gerente)">
                            <i class="fas fa-check-double"></i>
                        </button>` : ''}
                    ${(stAprov === 'Aguardando Assinatura' && niveis.assinarGerente) ? `
                        <button onclick="assinarAdvComoGerente(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-violet-600/20 hover:bg-violet-600/40 border border-violet-500/40 text-violet-300 rounded-md text-xs transition" title="Confirmar Assinatura (Gerente)">
                            <i class="fas fa-file-signature"></i>
                        </button>` : ''}
                    <button onclick="abrirFichaAdvertenciaRH(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-md text-xs transition" title="Ver Ficha / Fluxo de Assinaturas">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button onclick="imprimirTermoAdvertenciaRH(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 rounded-md text-xs transition" title="Imprimir Carta de Advertência">
                        <i class="fas fa-print"></i>
                    </button>
                    ${podeEditarLinha ? `
                        <button onclick="abrirModalAdvertenciaRH(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-blue-600/20 hover:bg-blue-600/40 border border-blue-500/30 text-blue-300 rounded-md text-xs transition" title="Editar">
                            <i class="fas fa-edit"></i>
                        </button>` : ''}
                    ${podeExcluirLinha ? `
                        <button onclick="excluirAdvertenciaRH(${a.id})" class="w-7 h-7 inline-flex items-center justify-center bg-red-600/20 hover:bg-red-600/40 border border-red-500/30 text-red-300 rounded-md text-xs transition" title="Excluir">
                            <i class="fas fa-trash"></i>
                        </button>` : ''}
                </div>
            </td>
        </tr>`;
    }).join('');
}

// -------------------- UPLOAD (COM COMPACTAÇÃO) & VISUALIZAÇÃO EM MODAL --------------------
export function abrirUploadPdfAdvertenciaRH(id) {
    const input = document.getElementById('rhAdvInputUploadRapido');
    if (!input) return;
    advState.uploadTargetId = id;
    input.value = '';
    input.click();
}

export async function processarUploadRapidoCartaRH(event) {
    const fileOriginal = event?.target?.files?.[0];
    const id = advState.uploadTargetId;
    advState.uploadTargetId = null;

    if (!fileOriginal || !id) return;

    const isPdf = fileOriginal.type === 'application/pdf' || /\.pdf$/i.test(fileOriginal.name);
    const isImagem = fileOriginal.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(fileOriginal.name);

    if (!isPdf && !isImagem) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Arquivo inválido', 'Selecione um arquivo PDF (.pdf) ou imagem (.jpg, .png, .webp).', 'warning');
        } else {
            alert('Selecione um arquivo PDF (.pdf) ou imagem (.jpg, .png, .webp).');
        }
        event.target.value = '';
        return;
    }

    const reg = advState.advertencias.find(a => String(a.id) === String(id));
    if (!reg) return;

    try {
        let arquivoParaEnvio = fileOriginal;
        let infoCompactacao = '';

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                title: isImagem ? 'Compactando e enviando...' : 'Importando arquivo...',
                text: isImagem ? 'Reduzindo o tamanho da imagem para economizar espaço, aguarde.' : 'Enviando a carta assinada, aguarde.',
                allowOutsideClick: false,
                background: '#0f172a',
                color: '#f8fafc',
                didOpen: () => Swal.showLoading()
            });
        }

        if (isImagem) {
            arquivoParaEnvio = await compactarImagemParaUpload(fileOriginal, 1600, 0.72);
            if (arquivoParaEnvio.size < fileOriginal.size) {
                infoCompactacao = ` (compactado de ${formatarTamanhoArquivo(fileOriginal.size)} para ${formatarTamanhoArquivo(arquivoParaEnvio.size)})`;
            }
        }

        await uploadPdfAssinadoDB(reg, arquivoParaEnvio);
        await window.carregarAdvertenciasRH?.();

        const modalAnexo = document.getElementById('modalVisualizarAnexoAdvRH');
        if (modalAnexo && !modalAnexo.classList.contains('hidden')) {
            await visualizarPdfAdvertenciaRH(reg.id);
        }

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                title: 'Arquivo importado!',
                text: `A carta assinada foi vinculada ao registro com sucesso${infoCompactacao}.`,
                icon: 'success',
                background: '#0f172a',
                color: '#f8fafc'
            });
        }
    } catch (err) {
        console.error('[RH Advertências] Erro ao importar arquivo:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire('Erro ao importar arquivo', err.message || 'Falha ao enviar o arquivo.', 'error');
        } else {
            alert('Erro ao importar arquivo: ' + err.message);
        }
    } finally {
        event.target.value = '';
    }
}

export async function visualizarPdfAdvertenciaRH(id) {
    const reg = advState.advertencias.find(a => String(a.id) === String(id));
    if (!reg) return;

    const url = await obterUrlPdfAssinadoDB(reg);
    if (!url) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Nenhum arquivo anexado para este registro.', 'info');
        return;
    }

    const modal = document.getElementById('modalVisualizarAnexoAdvRH');
    const titulo = document.getElementById('modalAnexoAdvTitulo');
    const subtitulo = document.getElementById('modalAnexoAdvSubtitulo');
    const corpo = document.getElementById('modalAnexoAdvCorpo');
    const btnBaixar = document.getElementById('btnAnexoAdvBaixar');
    const btnNovaAba = document.getElementById('btnAnexoAdvNovaAba');
    const btnSubstituir = document.getElementById('btnAnexoAdvSubstituir');

    if (!modal || !corpo) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
    }

    const nomeArquivo = reg.arquivo_assinado_nome || 'Documento_Assinado';
    const isImagem = /\.(jpg|jpeg|png|webp)(\?|$)/i.test(reg.arquivo_assinado_path || nomeArquivo || url);

    if (titulo) {
        titulo.innerHTML = `<i class="fas fa-file-signature text-emerald-400"></i> ${escapeHtml(reg.colaborador_nome || 'Colaborador')} — Medida #${reg.id}`;
    }
    if (subtitulo) {
        subtitulo.textContent = `${reg.nivel_aplicacao || 'Medida'} • ${reg.codigo_desvio || ''} • Arquivo: ${nomeArquivo}`;
    }
    if (btnBaixar) {
        btnBaixar.href = url;
        btnBaixar.setAttribute('download', nomeArquivo);
    }
    if (btnNovaAba) {
        btnNovaAba.href = url;
    }
    if (btnSubstituir) {
        btnSubstituir.onclick = () => abrirUploadPdfAdvertenciaRH(reg.id);
    }

    if (isImagem) {
        corpo.innerHTML = `
            <div class="w-full h-full flex items-center justify-center p-2">
                <img src="${escapeHtml(url)}" alt="${escapeHtml(nomeArquivo)}" class="max-w-full max-h-full object-contain rounded-lg shadow-xl border border-slate-800">
            </div>`;
    } else {
        corpo.innerHTML = `
            <iframe src="${escapeHtml(url)}" class="w-full h-full rounded-lg border border-slate-800 bg-white" title="${escapeHtml(nomeArquivo)}"></iframe>`;
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

export function fecharModalVisualizarAnexoAdvRH() {
    const modal = document.getElementById('modalVisualizarAnexoAdvRH');
    const corpo = document.getElementById('modalAnexoAdvCorpo');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (corpo) corpo.innerHTML = '';
}

// -------------------- MOTOR INTELIGENTE DE REINCIDÊNCIA --------------------
function determinarNivelPelaMatriz(itemMatriz, numeroOcorrencia) {
    if (!itemMatriz) return 'Orientação Educativa Notificada';
    const n = Math.max(1, parseInt(numeroOcorrencia, 10) || 1);
    const nStr = `${n}ª`;

    if (itemMatriz.nivel_1_orientacao === nStr) return 'Orientação Educativa Notificada';
    if (itemMatriz.nivel_2_adv_1 === nStr) return 'Advertência Escrita (1ª)';
    if (itemMatriz.nivel_3_adv_2 === nStr) return 'Advertência Escrita (2ª)';
    if (itemMatriz.nivel_4_suspensao === nStr) return 'Suspensão Temporária do contrato de trabalho';
    if (itemMatriz.nivel_5_rescisao === nStr) return 'Rescisão do Contrato de Trabalho';

    return 'Rescisão do Contrato de Trabalho';
}

export function calcularSugestaoMatrizAdvertenciaRH() {
    const colabId = document.getElementById('rhAdvColaborador')?.value;
    const matrizId = document.getElementById('rhAdvMatrizId')?.value;
    const editId = document.getElementById('rhAdvId')?.value;
    const box = document.getElementById('rhAdvBoxSugestaoMatriz');

    if (!box) return;
    if (!matrizId) {
        box.classList.add('hidden');
        return;
    }

    const item = advState.matriz.find(m => String(m.id) === String(matrizId));
    if (!item) {
        box.classList.add('hidden');
        return;
    }

    let anterioresMesmoDesvio = 0;
    let totalHistoricoColab = 0;
    if (colabId) {
        advState.advertencias.forEach(a => {
            if (editId && String(a.id) === String(editId)) return;
            if (String(a.colaborador_id) === String(colabId)) {
                totalHistoricoColab++;
                if (String(a.matriz_id) === String(item.id) || a.codigo_desvio === item.codigo) {
                    anterioresMesmoDesvio++;
                }
            }
        });
    }

    const proxOcorrencia = anterioresMesmoDesvio + 1;
    const medidaSugerida = determinarNivelPelaMatriz(item, proxOcorrencia);

    if (!editId) {
        document.getElementById('rhAdvOcorrenciaNum').value = proxOcorrencia;
        document.getElementById('rhAdvNivelAplicacao').value = medidaSugerida;
        aoMudarNivelAplicacaoModalRH();
    }

    const natLabel = item.subnivel ? `${item.natureza} (${item.subnivel})` : item.natureza;
    const clsBox = item.natureza.startsWith('Gravíssima')
        ? 'rounded-lg p-3 text-xs border space-y-1 bg-red-500/15 border-red-500/40 text-red-100'
        : (item.natureza === 'Grave'
            ? 'rounded-lg p-3 text-xs border space-y-1 bg-orange-500/15 border-orange-500/40 text-orange-100'
            : 'rounded-lg p-3 text-xs border space-y-1 bg-amber-500/10 border-amber-500/30 text-amber-100');

    box.className = clsBox;
    box.classList.remove('hidden');
    box.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span><i class="fas fa-robot mr-1"></i> Sugestão da Matriz (${escapeHtml(item.codigo)} • ${escapeHtml(natLabel)})</span>
            <span class="px-2 py-0.5 rounded bg-slate-900/80 text-white">${proxOcorrencia}ª ocorrência neste desvio</span>
        </div>
        <p><strong>Medida Prevista:</strong> <span class="underline">${escapeHtml(medidaSugerida)}</span></p>
        <p class="text-[11px] opacity-85">Histórico do colaborador: ${anterioresMesmoDesvio} registro(s) anterior(es) neste mesmo código • ${totalHistoricoColab} registro(s) disciplinar(es) no total.</p>
    `;
}

export function aoMudarNivelAplicacaoModalRH() {
    const nivel = document.getElementById('rhAdvNivelAplicacao')?.value || '';
    const boxSusp = document.getElementById('rhAdvBoxSuspensao');
    if (boxSusp) boxSusp.classList.toggle('hidden', !nivel.includes('Suspensão'));
}

export function calcularRetornoSuspensaoRH() {
    const dias = parseInt(document.getElementById('rhAdvDiasSuspensao')?.value || '0', 10);
    const inicio = document.getElementById('rhAdvDataInicioSusp')?.value;
    const inpRetorno = document.getElementById('rhAdvDataRetornoSusp');
    if (!inicio || !inpRetorno || dias <= 0) return;

    const dt = new Date(inicio + 'T00:00:00');
    dt.setDate(dt.getDate() + dias);
    inpRetorno.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

// -------------------- MODAL CRUD --------------------
export async function abrirModalAdvertenciaRH(id = null) {
    const niveis = obterNiveisAdv();
    if (!id && !niveis.criar) {
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Seu perfil não possui permissão para registrar novas abordagens/advertências.', 'error');
        return;
    }

    const regExistente = id ? advState.advertencias.find(a => String(a.id) === String(id)) : null;
    if (regExistente) {
        if (!niveis.editar) {
            if (typeof window.mostrarToast === 'function') window.mostrarToast('Seu perfil não possui permissão para editar advertências.', 'error');
            return;
        }
        const stAprov = regExistente.status_aprovacao || 'Aprovada';
        if (!niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada'].includes(stAprov)) {
            if (typeof window.mostrarToast === 'function') window.mostrarToast('Medidas já assinadas ou em aprovação não podem ser editadas diretamente.', 'warning');
            return;
        }
    }

    const form = document.getElementById('formAdvertenciaRH');
    if (form) form.reset();

    document.getElementById('rhAdvId').value = '';
    document.getElementById('rhAdvFiltroDesvioSelect').value = '';
    preencherSelectDesviosModal('');

    const hoje = getDataHojeISO();
    document.getElementById('rhAdvDataOcorrencia').value = hoje;
    document.getElementById('rhAdvDataAplicacao').value = hoje;
    document.getElementById('rhAdvAplicadoPor').value = getUsuarioLogadoNome();
    document.getElementById('rhAdvStatusAssinatura').value = 'Pendente Assinatura';
    document.getElementById('rhAdvBoxSugestaoMatriz')?.classList.add('hidden');

    const titulo = document.getElementById('rhAdvModalTitulo');
    const btnAssinSolic = document.getElementById('btnSalvarEAssinarAdv');

    if (regExistente) {
        const reg = regExistente;
        if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar Medida Disciplinar #${reg.id}`;
        document.getElementById('rhAdvId').value = reg.id;
        document.getElementById('rhAdvColaborador').value = reg.colaborador_id || '';
        document.getElementById('rhAdvDataOcorrencia').value = reg.data_ocorrencia || hoje;
        document.getElementById('rhAdvDataAplicacao').value = reg.data_aplicacao || hoje;
        document.getElementById('rhAdvMatrizId').value = reg.matriz_id || '';
        document.getElementById('rhAdvNivelAplicacao').value = reg.nivel_aplicacao || 'Orientação Educativa Notificada';
        document.getElementById('rhAdvOcorrenciaNum').value = reg.ocorrencia_numero || 1;
        document.getElementById('rhAdvDiasSuspensao').value = reg.dias_suspensao || 1;
        document.getElementById('rhAdvDataInicioSusp').value = reg.data_inicio_suspensao || '';
        document.getElementById('rhAdvDataRetornoSusp').value = reg.data_retorno_suspensao || '';
        document.getElementById('rhAdvPlaca').value = reg.placa_equipamento || '';
        document.getElementById('rhAdvLocal').value = reg.local_ocorrencia || '';
        document.getElementById('rhAdvStatusAssinatura').value = reg.status_assinatura || 'Pendente Assinatura';
        document.getElementById('rhAdvRelato').value = reg.relato_detalhado || '';
        document.getElementById('rhAdvAplicadoPor').value = reg.aplicado_por || reg.created_by || getUsuarioLogadoNome();
        document.getElementById('rhAdvTestemunha1').value = reg.testemunha_1 || '';
        document.getElementById('rhAdvTestemunha2').value = reg.testemunha_2 || '';
        document.getElementById('rhAdvObs').value = reg.observacoes || '';
        document.getElementById('rhAdvCidadeEmissao').value = reg.cidade_emissao || 'Mucuri/BA';
        calcularSugestaoMatrizAdvertenciaRH();

        await carregarAlcadaAdv({
            filialId: reg.filial_id,
            supervisorId: reg.supervisor_destino_id || '',
            coordenadorId: reg.coordenador_destino_id || '',
            gerenteId: reg.gerente_destino_id || '',
            exigeCoordenador: Boolean(reg.exige_coordenador)
        });

        if (btnAssinSolic) {
            const st = reg.status_aprovacao || 'Aprovada';
            const precisaAssin = !reg.solicitante_assinado_em || st === 'Rascunho' || st === 'Reprovada';
            btnAssinSolic.style.display = precisaAssin ? 'inline-flex' : 'none';
        }
    } else {
        if (titulo) titulo.innerHTML = '<i class="fas fa-gavel text-amber-400"></i> Nova Abordagem / Medida Disciplinar';
        await carregarAlcadaAdv({});
        if (btnAssinSolic) btnAssinSolic.style.display = 'inline-flex';
    }

    aoMudarNivelAplicacaoModalRH();

    const modal = document.getElementById('modalAdvertenciaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

export function fecharModalAdvertenciaRH() {
    const modal = document.getElementById('modalAdvertenciaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

export async function salvarAdvertenciaRH(event, assinarAposSalvar = false) {
    if (event) event.preventDefault();
    const formEl = document.getElementById('formAdvertenciaRH');
    if (formEl && !formEl.reportValidity()) return;

    const niveis = obterNiveisAdv();
    const id = document.getElementById('rhAdvId').value;
    if (!id && !niveis.criar) {
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Sem permissão para criar advertências.', 'error');
        return;
    }
    if (id && !niveis.editar) {
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Sem permissão para editar advertências.', 'error');
        return;
    }

    const colabId = document.getElementById('rhAdvColaborador').value;
    const matrizId = document.getElementById('rhAdvMatrizId').value;
    const colab = advState.colaboradores.find(c => String(c.id) === String(colabId));
    const itemMatriz = advState.matriz.find(m => String(m.id) === String(matrizId));

    if (!colab || !itemMatriz) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione o colaborador e o desvio da Matriz de Consequências.', 'warning');
        return;
    }

    const regAnterior = id ? advState.advertencias.find(a => String(a.id) === String(id)) : null;

    const selSup = document.getElementById('rhAdvSupervisorDestino');
    const supDestId = selSup && selSup.value ? Number(selSup.value) : null;
    const supDestNome = (selSup && selSup.selectedIndex > 0)
        ? (selSup.options[selSup.selectedIndex].getAttribute('data-nome') || selSup.options[selSup.selectedIndex].text.split('—')[0].trim())
        : null;

    const exigeCoord = document.getElementById('rhAdvExigeCoordenador')?.value === '1';
    const selCoord = document.getElementById('rhAdvCoordenadorDestino');
    const coordVal = selCoord ? selCoord.value : '';
    const coordDestId = (exigeCoord && coordVal && /^\d+$/.test(coordVal)) ? Number(coordVal) : null;
    const coordDestNome = (coordDestId && selCoord && selCoord.selectedIndex >= 0)
        ? (selCoord.options[selCoord.selectedIndex].getAttribute('data-nome') || selCoord.options[selCoord.selectedIndex].text.split('—')[0].trim())
        : null;

    const selGer = document.getElementById('rhAdvGerenteDestino');
    const gerDestId = selGer && selGer.value ? Number(selGer.value) : null;
    const gerDestNome = (selGer && selGer.selectedIndex > 0)
        ? (selGer.options[selGer.selectedIndex].getAttribute('data-nome') || selGer.options[selGer.selectedIndex].text.split('—')[0].trim())
        : null;

    const nivel = document.getElementById('rhAdvNivelAplicacao').value;
    const isSusp = nivel.includes('Suspensão');
    const diasSusp = isSusp ? (parseInt(document.getElementById('rhAdvDiasSuspensao').value, 10) || 1) : 0;
    const relatoNovo = (document.getElementById('rhAdvRelato').value || '').trim();
    const usuario = getUsuarioLogadoNome();

    let statusAprovFinal = 'Rascunho';
    let invalidouAssinaturas = false;
    if (regAnterior) {
        const jaTinhaAssin = Boolean(regAnterior.solicitante_assinado_em || regAnterior.supervisor_assinado_em || regAnterior.coordenador_assinado_em || regAnterior.gerente_assinado_em);
        const mudouCritico =
            String(regAnterior.colaborador_id || '') !== String(colab.id) ||
            String(regAnterior.matriz_id || '') !== String(itemMatriz.id) ||
            String(regAnterior.nivel_aplicacao || '') !== String(nivel) ||
            String(regAnterior.relato_detalhado || '').trim() !== relatoNovo ||
            Number(regAnterior.dias_suspensao || 0) !== Number(diasSusp);

        if (jaTinhaAssin && mudouCritico) {
            invalidouAssinaturas = true;
            statusAprovFinal = 'Rascunho';
        } else if (regAnterior.status_aprovacao === 'Reprovada') {
            statusAprovFinal = 'Rascunho';
        } else {
            statusAprovFinal = regAnterior.status_aprovacao || 'Aprovada';
        }
    }

    const payload = {
        filial_id: colab.filial_id || getFilialAtual(),
        colaborador_id: String(colab.id),
        colaborador_nome: colab.nome || '',
        colaborador_matricula: colab.cod_funcionario ? String(colab.cod_funcionario) : null,
        colaborador_funcao: colab.funcao || null,
        colaborador_cpf: colab.cpf || null,
        data_ocorrencia: document.getElementById('rhAdvDataOcorrencia').value,
        data_aplicacao: document.getElementById('rhAdvDataAplicacao').value,
        matriz_id: itemMatriz.id,
        codigo_desvio: itemMatriz.codigo,
        natureza_desvio: itemMatriz.natureza,
        subnivel_desvio: itemMatriz.subnivel || null,
        descricao_desvio: itemMatriz.descricao,
        ocorrencia_numero: parseInt(document.getElementById('rhAdvOcorrenciaNum').value, 10) || 1,
        nivel_aplicacao: nivel,
        dias_suspensao: diasSusp,
        data_inicio_suspensao: isSusp ? (document.getElementById('rhAdvDataInicioSusp').value || null) : null,
        data_retorno_suspensao: isSusp ? (document.getElementById('rhAdvDataRetornoSusp').value || null) : null,
        placa_equipamento: (document.getElementById('rhAdvPlaca').value || '').trim() || null,
        local_ocorrencia: (document.getElementById('rhAdvLocal').value || '').trim() || null,
        relato_detalhado: relatoNovo,
        aplicado_por: regAnterior ? (regAnterior.aplicado_por || usuario) : usuario,
        testemunha_1: (document.getElementById('rhAdvTestemunha1').value || '').trim() || null,
        testemunha_2: (document.getElementById('rhAdvTestemunha2').value || '').trim() || null,
        status_assinatura: document.getElementById('rhAdvStatusAssinatura').value || 'Pendente Assinatura',
        status_aprovacao: statusAprovFinal,
        supervisor_destino_id: supDestId,
        supervisor_destino_nome: supDestNome,
        exige_coordenador: exigeCoord,
        coordenador_destino_id: coordDestId,
        coordenador_destino_nome: coordDestNome,
        gerente_destino_id: gerDestId,
        gerente_destino_nome: gerDestNome,
        observacoes: (document.getElementById('rhAdvObs').value || '').trim() || null,
        cidade_emissao: (document.getElementById('rhAdvCidadeEmissao').value || 'Mucuri/BA').trim(),
        updated_by: usuario,
        updated_at: new Date().toISOString()
    };

    if (!id) {
        payload.created_by = usuario;
        payload.solicitante_usuario_id = window.currentUser ? Number(window.currentUser.id) : null;
        payload.solicitante_username = window.currentUser ? window.currentUser.username : null;
    }

    if (invalidouAssinaturas) {
        payload.solicitante_assinado_em = null;
        payload.solicitante_assinatura_cod = null;
        payload.supervisor_usuario_id = null;
        payload.supervisor_nome = null;
        payload.supervisor_assinado_em = null;
        payload.supervisor_assinatura_cod = null;
        payload.coordenador_usuario_id = null;
        payload.coordenador_nome = null;
        payload.coordenador_assinado_em = null;
        payload.coordenador_assinatura_cod = null;
        payload.aprovado_por = null;
        payload.aprovado_por_id = null;
        payload.data_aprovacao = null;
        payload.gerente_assinado_em = null;
        payload.gerente_assinatura_cod = null;
    }

    try {
        let registroSalvoId = await salvarAdvertenciaDB(id, payload);

        fecharModalAdvertenciaRH();
        await window.carregarAdvertenciasRH?.();
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
            window.atualizarIndicadorAssinaturaHeader();
        }

        if (!registroSalvoId) {
            const regMaisRecente = (advState.advertencias || [])
                .filter(a => String(a.colaborador_id) === String(colabId) && String(a.matriz_id) === String(itemMatriz.id))
                .sort((a, b) => (b.id || 0) - (a.id || 0))[0];
            registroSalvoId = regMaisRecente?.id || null;
        }

        if (invalidouAssinaturas && typeof window.mostrarToast === 'function') {
            window.mostrarToast('Dados críticos alterados: a medida voltou para Rascunho e exigirá novas assinaturas digitais.', 'warning');
        }

        if (assinarAposSalvar && registroSalvoId) {
            await assinarAdvComoSolicitante(registroSalvoId);
            return;
        }

        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(id ? 'Registro disciplinar atualizado!' : 'Rascunho salvo! Assine como Aplicador para enviar na alçada.', 'success');
        }
    } catch (err) {
        console.error('[RH Advertências] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar registro: ' + err.message, 'error');
    }
}

export async function excluirAdvertenciaRH(id) {
    const niveis = obterNiveisAdv();
    if (!niveis.excluir) {
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Seu perfil não possui permissão para excluir registros disciplinares.', 'error');
        return;
    }
    const reg = advState.advertencias.find(a => String(a.id) === String(id));
    if (reg && !niveis.isSuper && ((reg.status_aprovacao || 'Aprovada') === 'Aprovada' || reg.status_assinatura === 'Assinado')) {
        if (typeof window.mostrarToast === 'function') window.mostrarToast('Medidas já aprovadas ou assinadas pelo colaborador só podem ser excluídas por SuperAdmin.', 'warning');
        return;
    }

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Excluir registro disciplinar?',
            text: 'Esta ação removerá permanentemente o lançamento e o arquivo anexado (se houver).',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja excluir este registro disciplinar?');

    if (!confirmar) return;

    try {
        await excluirAdvertenciaDB(id, reg?.arquivo_assinado_path || null);
        await window.carregarAdvertenciasRH?.();
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
            window.atualizarIndicadorAssinaturaHeader();
        }
        if (typeof Swal !== 'undefined') Swal.fire('Excluído!', 'Registro removido com sucesso.', 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao excluir: ' + err.message, 'error');
    }
}