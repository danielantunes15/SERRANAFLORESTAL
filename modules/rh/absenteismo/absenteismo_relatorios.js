// ==================== modules/rh/absenteismo/absenteismo_relatorios.js ====================
// Aba de Relatórios do Módulo de Absenteísmo: Filtragem dedicada, Exportação em PDF e Excel (.xlsx)

window.gerarRelatorioAbsenteismo = function() {
    const filtroColab = document.getElementById('relColaborador')?.value || 'TODOS';
    const filtroInicio = document.getElementById('relDataInicio')?.value || '';
    const filtroFim = document.getElementById('relDataFim')?.value || '';
    const filtroTipo = document.getElementById('relTipo')?.value || 'TODOS';

    let filtrados = window.listaAbsenteismo || [];

    if (filtroColab !== 'TODOS') {
        filtrados = filtrados.filter(x => String(x.colaborador_id) === String(filtroColab));
    }
    if (filtroTipo !== 'TODOS') {
        filtrados = filtrados.filter(x => x.tipo_registro === filtroTipo);
    }
    if (filtroInicio || filtroFim) {
        const iniBusca = filtroInicio || '0000-01-01';
        const fimBusca = filtroFim || '9999-12-31';
        filtrados = filtrados.filter(x => {
            const intv = window.obterIntervaloRegistroAbs(x);
            return window.intervalosSeSobrepoemAbs(intv.inicio, intv.fim, iniBusca, fimBusca);
        });
    }

    window.paginacaoAbs.paginaAtual = 1;
    window.listaRelatorioFiltrada = window.ordenarListaAbs(filtrados);

    if (typeof window.renderizarTabelaAbsenteismo === 'function') {
        window.renderizarTabelaAbsenteismo();
    }
};

window.obterLinhasFormatadasRelatorioAbs = function() {
    const lista = window.listaRelatorioFiltrada || [];

    return lista.map(item => {
        const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Removido';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')
            : '-';

        let tipoStr = item.tipo_registro || '-';
        if (tipoStr === 'BANCO_HORAS') tipoStr = 'Banco Horas';
        else if (tipoStr === 'LICENCA') tipoStr = 'Licença';
        else if (tipoStr === 'FALTA') tipoStr = 'Falta/Ausência';
        else if (window.ehAtestadoINSS(item)) {
            tipoStr = window.ehAtestadoINSSPorSoma60(item) ? 'ATESTADO (INSS 60d)' : 'ATESTADO (INSS)';
        }

        const dataInicioBr = window.formatarDataAbs(item.data_inicio);
        const dataRetornoBr = (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') && (item.data_retorno || item.data_fim)
            ? window.formatarDataAbs(item.data_retorno || item.data_fim)
            : '-';

        const periodoStr = dataRetornoBr !== '-' ? `${dataInicioBr} até ${dataRetornoBr}` : dataInicioBr;

        let duracao = '';
        if (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') {
            duracao = `${item.dias_afastamento || 1} dia(s)`;
        } else if (item.tipo_registro === 'FALTA') {
            duracao = '1 dia (Falta)';
        } else {
            duracao = `${item.quantidade_horas || 0}h`;
        }

        let motivoCid = item.motivo || '-';
        if (item.tipo_registro === 'ATESTADO' && item.cid) {
            motivoCid = `[CID: ${item.cid}] ${motivoCid}`;
        }

        const statusRh = item.tipo_registro === 'FALTA'
            ? (item.status_rh || 'Pendente')
            : (window.ehAtestadoLongoRH(item) ? window.obterStatusRetornoRH(item) : '-');

        return {
            mat,
            nome,
            tipoStr,
            dataInicioBr,
            dataRetornoBr,
            periodoStr,
            duracao,
            cid: item.cid || '-',
            medico: item.medico_nome || '-',
            motivo: item.motivo || '-',
            motivoCid,
            statusRh,
            observacoes: item.observacoes || ''
        };
    });
};

window.imprimirRelatorioAbsenteismo = function() {
    if (typeof window.jspdf === 'undefined') {
        alert("Biblioteca PDF (jsPDF) não carregada. Atualize a página.");
        return;
    }

    const linhas = window.obterLinhasFormatadasRelatorioAbs();
    if (linhas.length === 0) {
        alert("Nenhum registro encontrado para exportar no relatório.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');

    doc.setFontSize(16);
    doc.setTextColor(41, 128, 185);
    doc.text("Relatório de Absenteísmo - Histórico Geral", 14, 18);

    doc.setFontSize(9.5);
    doc.setTextColor(100, 100, 100);
    doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}  |  Total: ${linhas.length} registro(s)`, 14, 25);

    const colabSelect = document.getElementById('relColaborador');
    const nomeFiltro = colabSelect ? colabSelect.options[colabSelect.selectedIndex].text : 'Todos';
    const dIni = document.getElementById('relDataInicio')?.value;
    const dFim = document.getElementById('relDataFim')?.value;
    const periodoTxt = (dIni || dFim)
        ? `Período: ${dIni ? window.formatarDataAbs(dIni) : 'Início'} até ${dFim ? window.formatarDataAbs(dFim) : 'Hoje'}`
        : 'Período: Completo';

    doc.text(`Colaborador: ${nomeFiltro}  |  ${periodoTxt}`, 14, 31);

    const bodyData = linhas.map(l => [
        l.mat,
        l.nome,
        l.tipoStr,
        l.periodoStr,
        l.duracao,
        l.statusRh,
        l.motivoCid
    ]);

    doc.autoTable({
        startY: 37,
        head: [['Matrícula', 'Colaborador', 'Tipo', 'Período / Data', 'Duração', 'Status RH', 'Motivo / Detalhes']],
        body: bodyData,
        theme: 'grid',
        headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        alternateRowStyles: { fillColor: [245, 247, 250] }
    });

    doc.save(`Relatorio_Absenteismo_Serrana_${Date.now()}.pdf`);
};

window.exportarExcelAbsenteismo = function() {
    const linhas = window.obterLinhasFormatadasRelatorioAbs();
    if (linhas.length === 0) {
        alert("Nenhum registro encontrado para exportar.");
        return;
    }

    const dadosPlanilha = linhas.map(l => ({
        'Matrícula': l.mat,
        'Colaborador': l.nome,
        'Tipo': l.tipoStr,
        'Data Início': l.dataInicioBr,
        'Data Retorno': l.dataRetornoBr,
        'Duração': l.duracao,
        'CID': l.cid,
        'Médico': l.medico,
        'Motivo': l.motivo,
        'Status RH': l.statusRh,
        'Observações': l.observacoes
    }));

    const dataArquivo = window.dateParaIsoAbs(new Date());

    // Se SheetJS (XLSX) estiver carregado no sistema, exporta .xlsx real
    if (typeof XLSX !== 'undefined' && XLSX.utils) {
        const ws = XLSX.utils.json_to_sheet(dadosPlanilha);
        ws['!cols'] = [
            { wch: 10 }, { wch: 30 }, { wch: 18 }, { wch: 13 }, { wch: 13 },
            { wch: 14 }, { wch: 10 }, { wch: 22 }, { wch: 32 }, { wch: 18 }, { wch: 30 }
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Absenteismo');
        XLSX.writeFile(wb, `Relatorio_Absenteismo_${dataArquivo}.xlsx`);
        return;
    }

    // Fallback seguro em CSV (UTF-8 com BOM, separador ";") para abrir direto no Excel
    const cabecalhos = Object.keys(dadosPlanilha[0]);
    const escaparCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const linhasCsv = [
        cabecalhos.map(escaparCsv).join(';'),
        ...dadosPlanilha.map(row => cabecalhos.map(k => escaparCsv(row[k])).join(';'))
    ];

    const blob = new Blob(['\uFEFF' + linhasCsv.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Relatorio_Absenteismo_${dataArquivo}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};