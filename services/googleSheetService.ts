
import { Prompt } from '../types';

const extractSheetId = (url: string): string | null => {
    const match = url.match(/\/d\/(.*?)\//);
    return match ? match[1] : null;
};

const parseCsv = (csvText: string): Prompt[] => {
    const rows = csvText.trim().split(/\r?\n/);
    if (rows.length < 2) return []; // Expect at least a header and one data row

    // Skip header row (index 0)
    const dataRows = rows.slice(1);

    return dataRows.map(row => {
        // Simple CSV parsing: split by comma.
        // This might not handle commas within quoted strings perfectly.
        const columns = row.split(',');
        return {
            pagePrompt: columns[0]?.trim() || '',
            imagePrompt: columns[1]?.trim() || '',
        };
    }).filter(p => p.pagePrompt && p.imagePrompt); // Filter out empty rows
};

export const getPromptsFromSheet = async (sheetUrl: string): Promise<Prompt[]> => {
    const sheetId = extractSheetId(sheetUrl);
    if (!sheetId) {
        throw new Error("Invalid Google Sheet URL. Please provide a valid share link.");
    }

    const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;

    try {
        const response = await fetch(csvUrl);
        if (!response.ok) {
            throw new Error(`Failed to fetch Google Sheet data. Status: ${response.status}. Make sure the sheet is public.`);
        }
        const csvText = await response.text();
        return parseCsv(csvText);
    } catch (error) {
        console.error("Error fetching or parsing Google Sheet:", error);
        throw new Error("Could not retrieve or parse the Google Sheet. Please ensure the URL is correct and the sheet is publicly accessible ('Anyone with the link can view').");
    }
};
