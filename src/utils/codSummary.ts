export interface CodRow {
    total_amount: number | string | null;
    payment_status: string | null;
}

export interface CodBucket {
    pending_count: number;
    pending_amount: number;
    collected_count: number;
    collected_amount: number;
}

/**
 * Splits a list of bookings/orders into pending vs collected COD cash,
 * by comparing payment_status against the value that means "collected"
 * for that booking type (SUCCESS for at-home, COD_COLLECTED for at-salon).
 */
export const summarizeCod = (rows: CodRow[] | null, collectedStatus: string): CodBucket => {
    const list = rows || [];
    const pending = list.filter((r) => r.payment_status !== collectedStatus);
    const collected = list.filter((r) => r.payment_status === collectedStatus);
    return {
        pending_count: pending.length,
        pending_amount: pending.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0),
        collected_count: collected.length,
        collected_amount: collected.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0),
    };
};
