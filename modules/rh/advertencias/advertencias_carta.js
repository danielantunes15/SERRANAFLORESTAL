// ==================== modules/rh/advertencias/advertencias_carta.js ====================

import {
    advState,
    getDataHojeISO,
    formatarDataBR,
    dataPorExtenso,
    escapeHtml,
    getAdvertenciasFiltradas
} from './advertencias_core.js?v=4.0.0';
import { renderizarBlocoAssinaturasEmpresaImpressaoAdv } from './advertencias_workflow.js?v=4.0.0';

function formatarCPF(cpf) {
    const digitos = String(cpf || '').replace(/\D/g, '');
    if (digitos.length === 11) {
        return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    }
    return String(cpf || '').trim();
}

export async function imprimirTermoAdvertenciaRH(id) {
    const reg = advState.advertencias.find(a => String(a.id) === String(id));
    if (!reg) return;

    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento('ADVERTENCIA', String(reg.id), false)
        : [];
    const blocoDigitaisHtml = renderizarBlocoAssinaturasEmpresaImpressaoAdv(reg, assinaturas);
    const isMinuta = Boolean(reg.status_aprovacao && reg.status_aprovacao !== 'Aprovada');
    const logoUrl = new URL('assets/logo.png', window.location.href).href;

    const nivel = String(reg.nivel_aplicacao || '');
    const isOrientacaoVerbal = nivel.includes('Orientação');
    const cidade = reg.cidade_emissao || 'Mucuri/BA';
    const dataExt = dataPorExtenso(reg.data_aplicacao || getDataHojeISO());

    let tituloCarta = 'CARTA DE ADVERTÊNCIA';
    let termoMedida = 'ADVERTÊNCIA';
    let termoCiente = 'ADVERTIDO(A)';

    if (isOrientacaoVerbal) {
        tituloCarta = 'ORIENTAÇÃO EDUCATIVA NOTIFICADA';
        termoMedida = 'ORIENTAÇÃO EDUCATIVA';
        termoCiente = 'ORIENTADO(A)';
    } else if (nivel.includes('Suspensão')) {
        tituloCarta = 'CARTA DE SUSPENSÃO DISCIPLINAR';
        termoMedida = 'SUSPENSÃO DISCIPLINAR';
        termoCiente = 'SUSPENSO(A)';
    } else if (nivel.includes('Rescisão')) {
        tituloCarta = 'COMUNICADO DE RESCISÃO CONTRATUAL';
        termoMedida = 'RESCISÃO CONTRATUAL';
        termoCiente = 'NOTIFICADO(A)';
    }

    const paragrafosRelato = String(reg.relato_detalhado || '-')
        .split(/\n+/)
        .map(p => p.trim())
        .filter(Boolean);

    const htmlRelato = paragrafosRelato.map((p, idx) => {
        const prefixo = idx === 0 ? '<span class="seta">&rarr;</span> ' : '';
        return `<p class="relato-p">${prefixo}${escapeHtml(p)}</p>`;
    }).join('');

    const blocoSuspensao = nivel.includes('Suspensão')
        ? `<p class="paragrafo">
                Em razão da medida aplicada, fica estabelecida a suspensão das atividades pelo período de
                <strong>${reg.dias_suspensao || 1} dia(s)</strong>, com início em
                <strong>${formatarDataBR(reg.data_inicio_suspensao)}</strong> e retorno previsto em
                <strong>${formatarDataBR(reg.data_retorno_suspensao)}</strong>, sem remuneração correspondente aos dias suspensos.
           </p>`
        : '';

    const nomeColabUpper = escapeHtml(String(reg.colaborador_nome || '').toUpperCase());
    const nomeColabNormal = escapeHtml(reg.colaborador_nome || '');
    const cpfFormatado = escapeHtml(formatarCPF(reg.colaborador_cpf) || '____________________');
    const test1 = reg.testemunha_1 ? escapeHtml(reg.testemunha_1) : '';
    const test2 = reg.testemunha_2 ? escapeHtml(reg.testemunha_2) : '';

    const blocoCienciaColab = !isOrientacaoVerbal
        ? `<div class="bloco-ciencia-colab">
                <div class="linha-ass">
                    <strong>${nomeColabNormal}</strong><br>
                    CPF: ${cpfFormatado} — Ciência do(a) Colaborador(a)
                </div>
           </div>`
        : '';

    const blocoAssinaturasFinal = blocoDigitaisHtml
        ? `${blocoDigitaisHtml}${blocoCienciaColab}`
        : `<div class="assinaturas-principais${isOrientacaoVerbal ? ' somente-empresa' : ''}">
                <div class="linha-ass">
                    <strong>Serranalog Florestal LTDA</strong><br>
                    CNPJ nº 64.120.338/0001-60
                </div>
                ${!isOrientacaoVerbal ? `
                <div class="linha-ass">
                    <strong>${nomeColabNormal}</strong><br>
                    CPF: ${cpfFormatado}
                </div>` : ''}
           </div>`;

    const win = window.open('', '_blank', 'width=900,height=800');
    if (!win) {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Pop-up bloqueado', 'Libere pop-ups no navegador ou clique no botão de impressão na lista de advertências.', 'warning');
        }
        return;
    }

    win.document.write(`
        <!DOCTYPE html>
        <html lang="pt-br">
        <head>
            <meta charset="UTF-8">
            <title>${tituloCarta} - ${nomeColabUpper}</title>
            <style>
                @page { size: A4 portrait; margin: 14mm 18mm; }
                * { box-sizing: border-box; }
                body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 12px; line-height: 1.55; margin: 0; padding: 20px; background: #e2e8f0; }
                .no-print { max-width: 210mm; margin: 0 auto 12px auto; text-align: right; }
                .no-print button { padding: 8px 16px; background: #1e293b; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 12.5px; }

                .folha-a4 {
                    width: 210mm;
                    min-height: 297mm;
                    margin: 0 auto;
                    padding: 14mm 18mm;
                    background: #fff;
                    box-shadow: 0 4px 20px rgba(15, 23, 42, 0.15);
                    display: block;
                }

                .topo-logo { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
                .topo-logo img { height: 42px; filter: grayscale(100%) contrast(1.15); }
                .protocolo-topo { font-size: 10px; color: #444; font-family: monospace; }

                .minuta-banner { border: 1.5px dashed #334155; padding: 5px 10px; text-align: center; font-size: 10px; font-weight: bold; letter-spacing: 0.4px; color: #334155; margin-bottom: 16px; text-transform: uppercase; }

                .titulo { text-align: center; font-size: 16px; font-weight: bold; letter-spacing: 0.6px; margin: 6px 0 20px 0; text-transform: uppercase; }
                .data-local { margin: 0 0 18px 0; }
                .destinatario { margin: 0 0 18px 0; line-height: 1.5; }
                .paragrafo { text-align: justify; margin: 0 0 13px 0; }
                .relato-box { margin: 12px 0 16px 0; }
                .relato-p { text-align: justify; margin: 0 0 9px 0; }
                .seta { font-weight: bold; }
                .frase-seguranca { text-align: center; font-style: italic; font-weight: bold; margin: 20px 0 24px 0; font-size: 11.5px; }

                .bloco-assinaturas-digitais { margin-top: 20px; padding-top: 12px; border-top: 1.5px solid #111; page-break-inside: avoid; }
                .bloco-dig-titulo { font-size: 9.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.35px; margin-bottom: 12px; color: #111; }
                .sigs-digitais-grid { display: grid; gap: 14px; text-align: center; align-items: start; }
                .sig-digital-col { display: flex; flex-direction: column; justify-content: flex-start; }
                .sig-rubrica-slot { height: 42px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 4px; }
                .sig-rubrica-img { max-height: 38px; max-width: 100%; object-fit: contain; filter: grayscale(100%) contrast(125%); }
                .sig-pending-txt { font-size: 8.5px; color: #555; font-style: italic; padding-bottom: 4px; }
                .sig-line-sm { border-top: 1px solid #111; padding-top: 4px; font-size: 9.5px; font-weight: bold; color: #111; }
                .sig-sub-sm { font-size: 8px; color: #222; line-height: 1.3; }
                .sig-code-sm { font-family: monospace; font-size: 7.5px; color: #444; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #bbb; line-height: 1.25; }
                .bloco-dig-rodape { margin-top: 10px; font-size: 8px; color: #444; text-align: center; }

                .bloco-ciencia-colab { max-width: 340px; width: 100%; margin: 42px auto 0 auto; text-align: center; page-break-inside: avoid; }
                .assinaturas-principais { display: grid; grid-template-columns: 1fr 1fr; gap: 42px; margin-top: 36px; text-align: center; page-break-inside: avoid; }
                .assinaturas-principais.somente-empresa { grid-template-columns: 1fr; max-width: 340px; margin-left: auto; margin-right: auto; }
                .linha-ass { border-top: 1px solid #111; padding-top: 6px; font-size: 11.5px; line-height: 1.4; }

                .bloco-testemunhas { margin-top: 34px; page-break-inside: avoid; }
                .bloco-testemunhas h4 { margin: 0 0 16px 0; font-size: 11.5px; font-weight: bold; text-transform: uppercase; }
                .grid-testemunhas { display: grid; grid-template-columns: 1fr 1fr; gap: 42px; font-size: 11.5px; }
                .testemunha-item .ass-linha { display: flex; align-items: flex-end; gap: 6px; margin-bottom: 8px; }
                .testemunha-item .traco { flex: 1; border-bottom: 1px solid #111; height: 14px; }
                .testemunha-item .campo { margin: 4px 0; }

                /* Modo compacto automático apenas se o relato for muito longo e ultrapassar 1 folha A4 */
                .folha-a4.compacto { font-size: 11px; line-height: 1.42; }
                .folha-a4.compacto .topo-logo { margin-bottom: 8px; }
                .folha-a4.compacto .topo-logo img { height: 34px; }
                .folha-a4.compacto .minuta-banner { margin-bottom: 10px; padding: 4px 8px; }
                .folha-a4.compacto .titulo { font-size: 14.5px; margin: 2px 0 12px 0; }
                .folha-a4.compacto .data-local, .folha-a4.compacto .destinatario { margin-bottom: 10px; }
                .folha-a4.compacto .paragrafo { margin-bottom: 8px; }
                .folha-a4.compacto .relato-box { margin: 8px 0 10px 0; }
                .folha-a4.compacto .relato-p { margin-bottom: 6px; }
                .folha-a4.compacto .frase-seguranca { margin: 12px 0 14px 0; font-size: 11px; }
                .folha-a4.compacto .bloco-assinaturas-digitais { margin-top: 12px; padding-top: 8px; }
                .folha-a4.compacto .sig-rubrica-slot { height: 34px; }
                .folha-a4.compacto .sig-rubrica-img { max-height: 32px; }
                .folha-a4.compacto .bloco-ciencia-colab { margin-top: 26px; }
                .folha-a4.compacto .bloco-testemunhas { margin-top: 20px; }
                .folha-a4.compacto .bloco-testemunhas h4 { margin-bottom: 10px; }

                @media print {
                    body { background: #fff; padding: 0; }
                    .no-print { display: none; }
                    .folha-a4 {
                        width: 100%;
                        min-height: auto;
                        margin: 0;
                        padding: 0;
                        box-shadow: none;
                    }
                }
            </style>
        </head>
        <body>
            <div class="no-print">
                <button onclick="window.print()">Imprimir / Salvar PDF</button>
            </div>

            <div class="folha-a4" id="folhaCartaAdv">
                <div class="topo-logo">
                    <img src="${logoUrl}" alt="Serranalog Florestal" onerror="this.style.display='none'">
                    <span class="protocolo-topo">Protocolo RH #${reg.id} • ${escapeHtml(reg.codigo_desvio || '')}</span>
                </div>

                ${isMinuta ? `<div class="minuta-banner">MINUTA — AGUARDANDO CONCLUSÃO DA APROVAÇÃO E ASSINATURA DIGITAL GERENCIAL (${escapeHtml(reg.status_aprovacao)})</div>` : ''}

                <div class="titulo">${tituloCarta}</div>

                <p class="data-local">${escapeHtml(cidade)}, ${dataExt}.</p>

                <div class="destinatario">
                    <div>Prezado(a) Senhor(a): <strong>${nomeColabUpper}</strong></div>
                    <div>CPF nº ${cpfFormatado}</div>
                </div>

                <p class="paragrafo">
                    Pela presente, a bem das normas e regulamentos desta Empresa, vimos aplicar a Vossa Senhoria a presente
                    <strong>${termoMedida}</strong> haja vista ter praticado a seguinte infração contratual:
                </p>

                <div class="relato-box">
                    ${htmlRelato}
                </div>

                ${blocoSuspensao}

                <p class="paragrafo">
                    Fica Vossa Senhoria <strong>${termoCiente}</strong> e expressamente ciente de que a aludida infração contratual
                    não mais poderá se repetir, sob pena de desligamento por justa causa, nos termos do artigo 482 da CLT, bem como
                    do Procedimento Disciplinar que Vossa Senhoria recebeu quando da sua contratação pela empresa.
                </p>

                <p class="frase-seguranca">
                    Segurança no trânsito é um direito de todos. Pratique uma direção segura!
                </p>

                ${blocoAssinaturasFinal}

                <div class="bloco-testemunhas">
                    <h4>TESTEMUNHAS:</h4>
                    <div class="grid-testemunhas">
                        <div class="testemunha-item">
                            <div class="ass-linha">
                                <span>1ª)</span>
                                <span class="traco"></span>
                            </div>
                            <div class="campo">Nome: ${test1 || '_________________________________'}</div>
                            <div class="campo">RG: ____________________________________</div>
                        </div>
                        <div class="testemunha-item">
                            <div class="ass-linha">
                                <span>2ª)</span>
                                <span class="traco"></span>
                            </div>
                            <div class="campo">Nome: ${test2 || '_________________________________'}</div>
                            <div class="campo">RG: ____________________________________</div>
                        </div>
                    </div>
                </div>
            </div>

            <script>
                function ajustarProporcaoA4() {
                    const folha = document.getElementById('folhaCartaAdv');
                    if (!folha) return;
                    folha.classList.remove('compacto');
                    const alturaUtilA4Px = 1015; // altura útil da folha A4 considerando margens de 14mm
                    if (folha.scrollHeight > alturaUtilA4Px) {
                        folha.classList.add('compacto');
                    }
                }
                window.addEventListener('load', ajustarProporcaoA4);
                window.addEventListener('beforeprint', ajustarProporcaoA4);
            </script>
        </body>
        </html>
    `);
    win.document.close();
}

export function exportarAdvertenciasRHExcel() {
    const lista = getAdvertenciasFiltradas();
    if (lista.length === 0) {
        alert('Nenhum registro encontrado para exportar.');
        return;
    }

    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: middle; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 13pt; font-weight: bold; text-align: center; }
            .header { background-color: #b45309; color: #ffffff; font-weight: bold; text-align: center; }
            .center { text-align: center; }
        </style>
    </head>
    <body>
        <table>
            <tr><td colspan="14" class="title">SERRANALOG FLORESTAL LTDA — CNPJ nº 64.120.338/0001-60 — CONTROLE DE ABORDAGENS E MEDIDAS DISCIPLINARES (RH)</td></tr>
            <tr>
                <th class="header">Data Fato</th>
                <th class="header">Data Aplicação</th>
                <th class="header">Matrícula</th>
                <th class="header">Colaborador</th>
                <th class="header">CPF</th>
                <th class="header">Função</th>
                <th class="header">Código Matriz</th>
                <th class="header">Natureza</th>
                <th class="header">Desvio</th>
                <th class="header">Ocorrência</th>
                <th class="header">Medida Aplicada</th>
                <th class="header">Aplicado Por</th>
                <th class="header">Assinatura</th>
                <th class="header">PDF Assinado</th>
            </tr>
    `;

    lista.forEach(a => {
        const statusPdf = (a.arquivo_assinado_url || a.arquivo_assinado_path) ? 'Anexado' : 'Pendente';
        html += `<tr>
            <td class="center">${formatarDataBR(a.data_ocorrencia)}</td>
            <td class="center">${formatarDataBR(a.data_aplicacao)}</td>
            <td class="center">${a.colaborador_matricula || '-'}</td>
            <td><strong>${escapeHtml(a.colaborador_nome)}</strong></td>
            <td class="center">${escapeHtml(formatarCPF(a.colaborador_cpf) || '-')}</td>
            <td>${escapeHtml(a.colaborador_funcao || '-')}</td>
            <td class="center"><strong>${escapeHtml(a.codigo_desvio || '-')}</strong></td>
            <td class="center">${escapeHtml(a.natureza_desvio || '-')}${a.subnivel_desvio ? ' (' + escapeHtml(a.subnivel_desvio) + ')' : ''}</td>
            <td>${escapeHtml(a.descricao_desvio || '-')}</td>
            <td class="center">${a.ocorrencia_numero || 1}ª</td>
            <td><strong>${escapeHtml(a.nivel_aplicacao)}</strong></td>
            <td>${escapeHtml(a.aplicado_por || '-')}</td>
            <td class="center">${escapeHtml(a.status_assinatura)}</td>
            <td class="center">${statusPdf}</td>
        </tr>`;
    });

    html += '</table></body></html>';

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Advertencias_e_Medidas_RH.xls';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}