import { Readable } from 'node:stream';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { customerInvoice } from './invoice-read';

interface InvoiceDocument extends Readable {
  font(name: string): this;
  fillColor(color: string): this;
  fontSize(size: number): this;
  moveDown(lines?: number): this;
  text(value: string): this;
  end(): void;
}

const PDFDocument = require('pdfkit') as new (options: { margin: number; size: string }) => InvoiceDocument;
const inr = (value: { toFixed(digits: number): string }) => 'INR ' + value.toFixed(2);

export function invoicePdf(invoice: ReturnType<typeof customerInvoice>, fontPath?: string) {
  const doc = new PDFDocument({ margin: 44, size: 'A4' });
  const font = fontPath || [
    join(process.env.SystemRoot ?? 'C:/Windows', 'Fonts', 'Nirmala.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf',
  ].find((candidate) => existsSync(candidate));
  if (font) doc.font(font);
  doc.fillColor('#b85347').fontSize(22)
    .text(font ? 'श्री गणेश प्रसाद ट्रेडर्स' : 'Shree Ganesh Prasad Traders');
  doc.fillColor('#232b38').fontSize(11).text('9168928781').moveDown();
  doc.fontSize(19).text('INVOICE ' + invoice.code);
  doc.fontSize(11).text(invoice.date.toISOString().slice(0, 10) + '   ' + invoice.status);
  doc.moveDown().text('Invoice to: ' + invoice.customerName);
  doc.text(invoice.customerPhone).text(invoice.customerAddress).moveDown();
  doc.fillColor('#b85347').text('ITEMS').fillColor('#232b38');
  for (const line of invoice.lines) {
    doc.text(line.productName + ' — ' + line.brand);
    doc.text(line.quantity + ' ' + line.unit + ' × ' + inr(line.saleRate) + ' = ' + inr(line.total)).moveDown(0.45);
  }
  doc.moveDown().text('Subtotal: ' + inr(invoice.taxable));
  doc.text('CGST: ' + inr(invoice.cgst)).text('SGST: ' + inr(invoice.sgst));
  doc.fillColor('#b85347').fontSize(16).text('Total: ' + inr(invoice.total));
  doc.fillColor('#232b38').fontSize(11).text('Paid: ' + inr(invoice.paid) + '   Due: ' + inr(invoice.due)).moveDown();
  doc.text('Full payment is required within 7 days from invoice date.');
  doc.text('Goods once sold will not be returned without prior authorization.');
  doc.moveDown().text('Authorized Signatory');
  doc.end();
  return doc;
}
