function escapeCsvCell(value: string | number): string {
    let text = String(value);
    // Excel runs text that starts like a formula. A leading ' makes it show the text instead. Real numbers stay numbers.
    if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
    const csvLines = [headers, ...rows].map(row => row.map(escapeCsvCell).join(','));
    const csvContent = csvLines.join('\r\n');

    // Excel reads Sinhala and Tamil names correctly only when the file starts with this mark.
    const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
