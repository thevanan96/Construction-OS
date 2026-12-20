import { toast } from './feedback';
import { removeAttachment, uploadAttachment, validateAttachmentFile } from './storage';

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
