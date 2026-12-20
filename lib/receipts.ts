import { toast } from './feedback';
import { getAttachmentSignedUrl, removeAttachment, uploadAttachment, validateAttachmentFile } from './storage';

export const RECEIPT_FILE_TYPES = 'image/jpeg,image/png,image/webp,application/pdf';

/** Upload a payment receipt. Explains any problem to the user and returns null. */
export async function uploadReceipt(file: File, userId: string): Promise<string | null> {
    const validationError = validateAttachmentFile('payment-receipts', file);
    if (validationError) {
        toast.error("Couldn't use this receipt", { description: validationError });
        return null;
    }

    try {
        return await uploadAttachment('payment-receipts', userId, file);
    } catch (err) {
        console.error('Error uploading receipt:', err);
        toast.error('Receipt upload failed', { description: 'Please check your connection and try again.' });
        return null;
    }
}

/** Delete a receipt file that no saved payment uses. */
export function discardReceipt(path: string | undefined): void {
    if (path) removeAttachment('payment-receipts', path).catch(err => console.error('Error removing receipt:', err));
}

/** Show a saved receipt in a new tab. */
export async function openReceipt(path: string): Promise<void> {
    // Deliberately no noopener/noreferrer here: those make window.open() return null,
    // and we need the reference below to navigate the tab once the signed URL resolves.
    const newTab = window.open('', '_blank');
    const url = await getAttachmentSignedUrl('payment-receipts', path);
    if (url && newTab) {
        newTab.opener = null;
        newTab.location.href = url;
    } else {
        newTab?.close();
        toast.error('Could not open receipt', { description: 'Please check your connection and try again.' });
    }
}
