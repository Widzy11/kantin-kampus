import midtransClient from 'midtrans-client';
export const isProduction = process.env.MIDTRANS_IS_PRODUCTION === 'true';
export const serverKey = process.env.MIDTRANS_SERVER_KEY;
export const clientKey = process.env.MIDTRANS_CLIENT_KEY;
export const snap = serverKey && clientKey ? new midtransClient.Snap({isProduction,serverKey,clientKey}) : null;
