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
    const cidade = reg.cidade_emissao || 'Mucuri/BA';
    const dataExt = dataPorExtenso(reg.data_aplicacao || getDataHojeISO());

    let tituloCarta = 'CARTA DE ADVERTÊNCIA';
    let termoMedida = 'ADVERTÊNCIA';
    let termoCiente = 'ADVERTIDO(A)';

    if (nivel.includes('Orientação')) {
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
    const cpfFormatado = escapeHtml(reg.colaborador_cpf || '____________________');
    const test1 = reg.testemunha_1 ? escapeHtml(reg.testemunha_1) : '';
    const test2 = reg.testemunha_2 ? escapeHtml(reg.testemunha_2) : '';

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
                @page { size: A4; margin: 18mm 20mm; }
                body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 12.5px; line-height: 1.6; margin: 0; padding: 28px 42px; background: #fff; }
                .no-print { text-align: right; margin-bottom: 16px; }
                .no-print button { padding: 8px 16px; background: #1e293b; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; }
                .topo-logo { text-align: left; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; }
                .topo-logo img { height: 44px; filter: grayscale(100%) contrast(1.15); }
                .minuta-banner { border: 1.5px dashed #334155; padding: 6px 10px; text-align: center; font-size: 10.5px; font-weight: bold; letter-spacing: 0.5px; color: #334155; margin-bottom: 14px; text-transform: uppercase; }
                .bloco-assinaturas-digitais { margin-top: 24px; padding-top: 10px; border-top: 1.5px solid #111; page-break-inside: avoid; }
                .bloco-dig-titulo { font-size: 9.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 10px; color: #111; }
                .sigs-digitais-grid { display: grid; gap: 14px; text-align: center; }
                .sig-digital-col { display: flex; flex-direction: column; justify-content: flex-end; }
                .sig-rubrica-slot { height: 48px; display: flex; align-items: center; justify-content: center; margin-bottom: 4px; }
                .sig-rubrica-img { max-height: 46px; max-width: 100%; object-fit: contain; filter: grayscale(100%) contrast(125%); }
                .sig-pending-txt { font-size: 8.5px; color: #555; font-style: italic; }
                .sig-line-sm { border-top: 1px solid #111; padding-top: 4px; font-size: 10px; font-weight: bold; color: #111; }
                .sig-sub-sm { font-size: 9px; color: #222; line-height: 1.3; }
                .sig-code-sm { font-family: monospace; font-size: 8px; color: #444; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #bbb; line-height: 1.25; }
                .bloco-dig-rodape { margin-top: 8px; font-size: 8.5px; color: #444; text-align: center; }
                .titulo { text-align: center; font-size: 16px; font-weight: bold; letter-spacing: 0.6px; margin: 6px 0 22px 0; text-transform: uppercase; }
                .data-local { margin: 0 0 20px 0; }
                .destinatario { margin: 0 0 18px 0; line-height: 1.5; }
                .paragrafo { text-align: justify; margin: 0 0 14px 0; }
                .relato-box { margin: 14px 0 16px 0; }
                .relato-p { text-align: justify; margin: 0 0 10px 0; }
                .seta { font-weight: bold; }
                .frase-seguranca { text-align: center; font-style: italic; font-weight: bold; margin: 20px 0 36px 0; font-size: 12px; }
                .assinaturas-principais { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; margin-top: 32px; text-align: center; }
                .linha-ass { border-top: 1px solid #111; padding-top: 6px; font-size: 12px; line-height: 1.4; }
                .bloco-testemunhas { margin-top: 38px; }
                .bloco-testemunhas h4 { margin: 0 0 18px 0; font-size: 12px; font-weight: bold; text-transform: uppercase; }
                .grid-testemunhas { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; font-size: 12px; }
                .testemunha-item .ass-linha { display: flex; align-items: flex-end; gap: 6px; margin-bottom: 8px; }
                .testemunha-item .traco { flex: 1; border-bottom: 1px solid #111; height: 14px; }
                .testemunha-item .campo { margin: 4px 0; }
                @media print { .no-print { display: none; } body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="no-print">
                <button onclick="window.print()">Imprimir / Salvar PDF</button>
            </div>

            <div class="topo-logo">
                <img src="${logoUrl}" alt="Serranalog Florestal" onerror="this.style.display='none'">
                <span style="font-size:10px; color:#444; font-family:monospace;">Protocolo RH #${reg.id} • ${escapeHtml(reg.codigo_desvio || '')}</span>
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

            ${blocoDigitaisHtml ? `
                ${blocoDigitaisHtml}
                <div style="max-width: 340px; margin: 36px auto 0 auto; text-align: center;">
                    <div class="linha-ass">
                        <strong>${nomeColabNormal}</strong><br>
                        CPF: ${cpfFormatado} — Ciência do(a) Colaborador(a)
                    </div>
                </div>
            ` : `
                <div class="assinaturas-principais">
                    <div class="linha-ass">
                        <strong>Serranalog Florestal LTDA</strong><br>
                        CNPJ nº 64.120.338/0001-60
                    </div>
                    <div class="linha-ass">
                        <strong>${nomeColabNormal}</strong><br>
                        CPF: ${cpfFormatado}
                    </div>
                </div>
            `}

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
            <td class="center">${escapeHtml(a.colaborador_cpf || '-')}</td>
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