// ===== CONFIGURACAO =====
const SHEETS_API_URL = 'https://script.google.com/macros/s/AKfycbx7E_nAVO41CyPyhiQzkY8-wmL5u_POrngNASbpxnPYDRluNQuMzC8nsrKOGc079q0/exec';

let auditorias = [];
let taxaChart = null;

document.addEventListener('DOMContentLoaded', () => {
    init();
});

async function init() {
    const useSheets = SHEETS_API_URL.startsWith('https://');

    if (useSheets) {
        try {
            const response = await fetch(SHEETS_API_URL);
            const data = await response.json();
            auditorias = data.map(row => ({
                node: String(row.NODE || row.node || ''),
                status: String(row.Status || row.status || '')
            }));
        } catch (error) {
            console.error('Erro ao carregar do Sheets:', error);
            loadFromLocal();
        }
    } else {
        loadFromLocal();
    }

    setupListeners();
    render();
    updateLastUpdate();
}

function loadFromLocal() {
    const saved = localStorage.getItem('auditorias-edsp');
    if (saved) {
        auditorias = JSON.parse(saved);
    }
}

function setupListeners() {
    document.getElementById('filter-order').addEventListener('change', render);
    document.getElementById('btn-export-taxas').addEventListener('click', exportCSV);
}

function updateLastUpdate() {
    const now = new Date();
    const el = document.getElementById('last-update');
    if (el) el.textContent = now.toLocaleDateString('pt-BR') + ' ' + now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// ===== RESUMO POR BASE =====
function getNodeSummary() {
    const summary = {};
    auditorias.forEach(a => {
        if (!a.node) return;
        if (!summary[a.node]) summary[a.node] = { total: 0, pending: 0, done: 0 };
        summary[a.node].total++;
        if (a.status === 'Pendente') summary[a.node].pending++;
        if (a.status === 'Concluído' || a.status === 'Concluido') summary[a.node].done++;
    });
    return summary;
}

function getSortedData() {
    const nodeData = getNodeSummary();
    let arr = Object.entries(nodeData).map(([node, d]) => ({
        node: node,
        total: d.total,
        pending: d.pending,
        done: d.done,
        rate: d.total > 0 ? Math.round((d.done / d.total) * 100) : 0
    }));

    const order = document.getElementById('filter-order').value;
    if (order === 'rate-desc') arr.sort((a, b) => b.rate - a.rate);
    else if (order === 'rate-asc') arr.sort((a, b) => a.rate - b.rate);
    else if (order === 'node') arr.sort((a, b) => a.node.localeCompare(b.node));
    else if (order === 'pending-desc') arr.sort((a, b) => b.pending - a.pending);

    return arr;
}

// ===== RENDER =====
function render() {
    const data = getSortedData();
    renderCounters(data);
    renderChart(data);
    renderTable(data);
}

function renderCounters(data) {
    const totalBases = data.length;
    const bases100 = data.filter(d => d.rate === 100).length;
    const basesParcial = data.filter(d => d.rate > 0 && d.rate < 100).length;

    const totalItens = data.reduce((s, d) => s + d.total, 0);
    const totalDone = data.reduce((s, d) => s + d.done, 0);
    const taxaGeral = totalItens > 0 ? Math.round((totalDone / totalItens) * 100) : 0;

    document.getElementById('total-bases').textContent = totalBases;
    document.getElementById('bases-100').textContent = bases100;
    document.getElementById('bases-parcial').textContent = basesParcial;
    document.getElementById('taxa-geral').textContent = taxaGeral + '%';
}

function renderChart(data) {
    const labels = data.map(d => d.node);
    const rates = data.map(d => d.rate);
    const colors = rates.map(r => r === 100 ? '#27ae60' : r >= 50 ? '#f39c12' : '#e74c3c');

    // Ajusta altura do container conforme numero de bases
    const container = document.getElementById('chart-taxa-container');
    container.style.height = Math.max(400, data.length * 32) + 'px';

    if (taxaChart) taxaChart.destroy();

    const ctx = document.getElementById('chart-taxa').getContext('2d');
    taxaChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Taxa de Conclusão (%)',
                data: rates,
                backgroundColor: colors,
                borderRadius: 5
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                datalabels: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => {
                            const d = data[ctx.dataIndex];
                            return `${d.rate}% (${d.done}/${d.total} concluídos)`;
                        }
                    }
                }
            },
            scales: {
                x: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } }
            }
        }
    });
}

function renderTable(data) {
    const tbody = document.getElementById('taxas-tbody');
    tbody.innerHTML = data.map(d => {
        let barColor = d.rate === 100 ? '#27ae60' : d.rate >= 50 ? '#f39c12' : '#e74c3c';
        const textColor = d.rate === 0 ? 'color:#e74c3c; font-weight:800;' : '';
        return `
            <tr>
                <td><strong>${d.node}</strong></td>
                <td>${d.total}</td>
                <td>${d.pending}</td>
                <td>${d.done}</td>
                <td>
                    <div class="progress-bar-container">
                        <div class="progress-bar-fill" style="width:${d.rate}%; background:${barColor};"></div>
                        <span class="progress-bar-text" style="${textColor}">${d.rate}%</span>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// ===== EXPORTAR CSV =====
function exportCSV() {
    const data = getSortedData();
    const headers = ['Base', 'Total', 'Pendentes', 'Concluidos', 'Taxa (%)'];
    const rows = data.map(d => [d.node, d.total, d.pending, d.done, d.rate]);
    const csv = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `taxas_conclusao_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
}
