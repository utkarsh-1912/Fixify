'use client';

import { useState } from 'react';
import { Check, Copy, Send } from 'lucide-react';
import Dialog from '@/components/Dialog';
import { Field } from '@/components/Option';
import SohVisualizer from '@/components/SohVisualizer';
import { copyText } from '@/lib/copyText';
import { previewFixNewOrderSingle } from '@/lib/portfolioEngine';

/** A New Order Single from a signal. It is only copied or written in the ledger; nothing is sent. */
export default function OrderDialog({ symbol, side, price, onClose, onRecord, onCopy }) {
  const [order, setOrder] = useState(() => ({
    symbol, side, qty: 100, price, ordType: '2', clOrdId: `CL_${symbol}_${Date.now().toString().slice(-6)}`,
    senderCompId: 'TRADER_CLIENT', targetCompId: 'EXEC_BROKER', account: 'ACCT_QUANT_01', exDestination: 'NASDAQ', timeInForce: '0',
  }));
  const [copied, setCopied] = useState(false);
  const built = previewFixNewOrderSingle(order);
  const text = (key) => ({ value: order[key], onChange: (e) => setOrder({ ...order, [key]: e.target.value }), className: 'fx-input w-full' });
  const number = (key) => ({ type: 'number', min: 0, value: order[key], onChange: (e) => setOrder({ ...order, [key]: e.target.value === '' ? '' : Number(e.target.value) }), className: 'fx-input w-full' });
  const copy = async () => { onCopy(built); if (await copyText(built.pipeMessage)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } };

  return (
    <Dialog
      title={`${side === 'BUY' ? 'Buy' : 'Sell'} ${symbol}`} subtitle="Nothing is sent. Copy the message, or record it as filled in your ledger." icon={Send} size="wide" onClose={onClose}
      footer={<>
        <button type="button" onClick={copy} disabled={!built.ok} className="fx-btn-secondary">{copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy message'}</button>
        <button type="button" onClick={() => onRecord(order, built)} disabled={!built.ok} className="fx-btn-primary">Record as filled</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Symbol (55)"><input {...text('symbol')} /></Field>
        <Field label="Side (54)"><select {...text('side')}><option value="BUY">Buy</option><option value="SELL">Sell</option></select></Field>
        <Field label="Quantity (38)"><input {...number('qty')} /></Field>
        <Field label="Order type (40)"><select {...text('ordType')}><option value="1">Market</option><option value="2">Limit</option><option value="3">Stop</option></select></Field>
        <Field label="Price (44)"><input step="0.01" {...number('price')} /></Field>
        <Field label="Client order ID (11)"><input {...text('clOrdId')} /></Field>
        <Field label="Account (1)"><input {...text('account')} /></Field>
        <Field label="From (49)"><input {...text('senderCompId')} /></Field>
        <Field label="To (56)"><input {...text('targetCompId')} /></Field>
      </div>
      {built.ok ? <section aria-label="Message" className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5"><SohVisualizer content={built.pipeMessage} /></section> : <p role="alert" className="text-sm text-bad">{built.error}</p>}
    </Dialog>
  );
}
